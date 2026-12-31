using System.Collections.Concurrent;

namespace Chronicler.Worldgen;

public sealed partial class TerrainDetail
{
    private const double PoolStep = 0.3; // map units (~375 m) between the nodes on which the sea is traced
    private const int PoolBlock = 64, PoolMargin = 80, PoolSide = PoolBlock + (2 * PoolMargin); // nodes to a block, and around it: pools up to ~30 km wide are seen whole
    private const double NeverLand = 0.04; // elevation the sea's bed lies below the sea where only a delta could raise it

    private readonly ConcurrentDictionary<(int Column, int Row), Lazy<byte[]>> _pools = new(); // per node of a block and its margin: 0 land, 1 open sea, 2 a pool

    // Whether water at (x, y), as Sample has it, is a pool that land shuts off from the open sea, and so a lake (WG-036): what the
    // nearest node in the sea is, or a pool too small to have one. A delta's lagoons, which drain, are calm already; wide views,
    // whose pixels are as large as the nodes, leave pools be.
    private bool IsPool(double x, double y, Water cover, double drain, double pixel)
    {
        if (cover != Water.Ocean || drain >= 0 || pixel >= PoolStep)
        {
            return false;
        }
        (int i, int j) = ((int)Math.Round(x / PoolStep), (int)Math.Round(y / PoolStep));
        (int column, int row) = ((int)Math.Floor((double)i / PoolBlock), (int)Math.Floor((double)j / PoolBlock));
        byte[] nodes = _pools.GetOrAdd((column, row), key => new Lazy<byte[]>(() => Pools(key.Column, key.Row))).Value;
        int at = ((j - (row * PoolBlock) + PoolMargin) * PoolSide) + i - (column * PoolBlock) + PoolMargin;
        (double nearest, int kind) = (double.MaxValue, nodes[at]);
        for (int k = 0; k < 25 && nodes[at] == 0; k++)
        {
            (int dx, int dy) = ((k % 5) - 2, (k / 5) - 2);
            double distance = Square(((i + dx) * PoolStep) - x) + Square(((j + dy) * PoolStep) - y);
            if (nodes[at + (dy * PoolSide) + dx] is > 0 and byte found && distance < nearest)
            {
                (nearest, kind) = (distance, found);
            }
        }
        return kind != 1;
    }

    private byte[] Pools(int column, int row)
    {
        (int left, int top) = ((column * PoolBlock) - PoolMargin, (row * PoolBlock) - PoolMargin);
        byte[] nodes = new byte[PoolSide * PoolSide];
        var open = new Stack<int>();
        int octaves = Octaves(PoolStep / 3);
        for (int n = 0; n < nodes.Length; n++)
        {
            double x = (left + (n % PoolSide)) * PoolStep, y = (top + (n / PoolSide)) * PoolStep, inSea = Smooth(_inSea, x, y).H;
            if (inSea < 0.3)
            {
                continue;
            }
            bool sea = inSea > 0.99 && Smooth(_coarse, x, y).H < Heightmap.SeaLevel - NeverLand
                && !World.Deltas.Any(delta => Square(x - delta.Apex.X) + Square(y - delta.Apex.Y) < Square(1.7 * delta.Radius));
            if (!sea)
            {
                Relief ground = Base(x, y);
                sea = Sample(x, y, ground.H + Detail(x, y, ground, CountryAt(x, y), default, 0, octaves).H).Cover == Water.Ocean;
            }
            nodes[n] = (byte)(sea ? 2 : 0);
            if (sea && !Inside(n, PoolSide, PoolSide))
            {
                nodes[n] = 1;
                open.Push(n);
            }
        }
        while (open.TryPop(out int n))
        {
            for (int k = 0; k < 4; k++)
            {
                (int i, int j) = ((n % PoolSide) + Neighbours[2 * k], (n / PoolSide) + Neighbours[(2 * k) + 1]);
                int m = (j * PoolSide) + i;
                if (i >= 0 && j >= 0 && i < PoolSide && j < PoolSide && nodes[m] == 2)
                {
                    nodes[m] = 1;
                    open.Push(m);
                }
            }
        }
        return nodes;
    }
}
