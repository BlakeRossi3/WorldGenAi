using Chronicler.Core.Random;

namespace Chronicler.Sim;

// Landslides and lava that dam a valley (TIME-040). Most such dams burst within weeks; the few that hold may do so for thousands of years.
public sealed partial class HistoryMaker
{
    private readonly List<Lake> _lakes = [];
    private readonly Pcg32 _slides; // where the hills come down
    private readonly int[] _steep; // cells with hills high enough
    private readonly Pcg32 _flows; // where lava reaches a river

    private void Slide()
    {
        if (_steep.Length > 0 && _slides.Chance(0.12))
        {
            Dam(_slides.Pick(_steep), _year + _slides.NextInt(Step), _slides, 0.35, false);
        }
        foreach (Lake lake in _lakes.Where(lake => lake.To >= _year && lake.To < _year + Step))
        {
            // An old lake has silted up and leaves a meadow; a younger one goes all at once, down the valley.
            double wave = lake.To - lake.From > 800 ? 0 : 0.06, dead = 0;
            int at = lake.Cell;
            for (int k = 0; k < 5 && at >= 0 && _world.Water.Cover[_world.RegionOfCell(at)] == Worldgen.Water.Land; k++, wave *= 0.6)
            {
                double drowned = _people[at] * wave * _slides.NextDouble(0.3, 1);
                _people[at] -= drowned;
                dead += drowned;
                at = _world.Water.Downstream[_world.RegionOfCell(at)] - _world.Mesh.BoundaryRegionCount;
            }
            lake.Dead = (int)dead;
        }
    }

    // A dam across a valley, of which so large a share holds for years.
    private void Dam(int cell, int from, Pcg32 rng, double holds, bool lava)
    {
        int held = 0;
        if (rng.Chance(holds))
        {
            held = rng.NextInt(8, 25);
            while (held < 3000 && rng.Chance(0.62))
            {
                held = (int)(held * rng.NextDouble(2, 4));
            }
        }
        if (!_lakes.Exists(lake => lake.Cell == cell && lake.To > from))
        {
            _lakes.Add(new Lake(cell, from, lava) { To = Math.Min(from + held, History.Years), Homeless = held > 0 && _craft[cell] >= 1 ? (int)(0.15 * _people[cell]) : 0 });
        }
    }
}
