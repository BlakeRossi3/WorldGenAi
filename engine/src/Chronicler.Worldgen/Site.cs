namespace Chronicler.Worldgen;

/// <summary>The ground at one spot, as people see it who look for a place to live.</summary>
/// <param name="Dry">Whether it is land, not sea, lake or river.</param>
/// <param name="Metres">Height above the sea; of water, its surface.</param>
/// <param name="East">Rise over run towards the east.</param>
/// <param name="South">Rise over run towards the south.</param>
/// <param name="Brook">Metres above the nearest brook, river or lake.</param>
/// <param name="Bank">Metres from a river's water, or a brook's where looked at close up, infinite beyond some 25 to 60.</param>
/// <param name="Rain">Annual rainfall, mm.</param>
/// <param name="Worn">Whether brooks have cut the ground into spurs and hollows, which only a close look shows.</param>
public readonly record struct Site(bool Dry, double Metres, double East, double South, double Brook, double Bank, double Rain, bool Worn)
{
    /// <summary>Rise over run, uphill.</summary>
    public double Slope => Math.Sqrt((East * East) + (South * South));
}
