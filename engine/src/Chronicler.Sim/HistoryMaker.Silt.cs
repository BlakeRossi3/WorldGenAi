using Chronicler.Worldgen;

namespace Chronicler.Sim;

// Soil that ploughs loosen on the slopes goes down the rivers to the sea (TIME-040): farms wear out, deltas grow, harbours choke.
public sealed partial class HistoryMaker
{
    private const double Bare = 0.001, Wild = 0.00002; // metres of soil a year that a steep field loses, and that any land sends to the sea
    private const double Delivered = 0.1; // share of a field's loss that gets there; the rest stays in the valleys
    private const double Ploughed = 0.4; // share of the open land
    private const double Depth = 0.8; // metres of soil on a slope
    private const double Choked = 150e6; // m³ of the fields' silt that a river's harbour takes: it moves the coast some 3 km
    private const double Early = 0.1; // share of a delta's silt that lay there when the sea stopped rising, at the first campfire

    private readonly int[] _mouth; // per cell: the last cell on land that its water passes on its way to the sea, or -1 if a lake keeps its silt
    private readonly double[] _silt, _worn; // per cell at a river's mouth: m³ that came down, all of it; what fields sent
    private readonly int[] _fans; // the mouths of the world's deltas
    private readonly List<double[]> _fanned = []; // per frame: how much silt lies in each

    private void Wash()
    {
        foreach (int c in _land)
        {
            double steep = Math.Min(1, 0.1 + _rough[c]), lost = Step * Bare * steep * Ploughed * Worked(c);
            _soil[c] *= 1 - (lost / Depth);
            if (_mouth[c] is int mouth and >= 0)
            {
                double sent = lost * Delivered * Area * 1e6;
                _worn[mouth] += sent;
                _silt[mouth] += sent + (Step * Wild * steep * Area * 1e6);
                if (_worn[mouth] >= Choked && _worn[mouth] - sent < Choked && _open.GetValueOrDefault(mouth) is { Port: true } port)
                {
                    port.Silted = SomeYear();
                }
            }
        }
    }

    // Where the water of a cell reaches the sea.
    private int Mouth(int c)
    {
        while (true)
        {
            int next = _world.Water.Downstream[_world.RegionOfCell(c)];
            if (next < 0 || _world.Water.Cover[next] != Water.Land)
            {
                return next >= 0 && _world.Water.Cover[next] == Water.Ocean ? c : -1;
            }
            c = next - _world.Mesh.BoundaryRegionCount;
        }
    }
}
