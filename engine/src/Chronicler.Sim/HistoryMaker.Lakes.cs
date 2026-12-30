using Chronicler.Core.Random;

namespace Chronicler.Sim;

// Landslides that dam a valley (TIME-040). Most such dams burst within weeks; the few that hold may do so for thousands of years.
public sealed partial class HistoryMaker
{
    private readonly List<Lake> _lakes = [];
    private readonly Pcg32 _slides; // where the hills come down
    private readonly int[] _steep; // cells with hills high enough

    private void Slide()
    {
        if (_steep.Length > 0 && _slides.Chance(0.12))
        {
            int cell = _slides.Pick(_steep), from = _year + _slides.NextInt(Step), held = 0;
            if (_slides.Chance(0.35))
            {
                held = _slides.NextInt(8, 25);
                while (held < 3000 && _slides.Chance(0.62))
                {
                    held = (int)(held * _slides.NextDouble(2, 4));
                }
            }
            if (!_lakes.Exists(lake => lake.Cell == cell && lake.To > from))
            {
                _lakes.Add(new Lake(cell, from) { To = Math.Min(from + held, History.Years), Homeless = held > 0 && _craft[cell] >= 1 ? (int)(0.15 * _people[cell]) : 0 });
            }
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
}
