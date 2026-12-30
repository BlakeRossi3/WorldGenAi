using Chronicler.Peoples;

namespace Chronicler.Sim;

/// <summary>Why a war began, a region broke away, a ruler was overthrown or a realm fell.</summary>
public enum Reason : byte
{
    /// <summary>No reason but its own strength: a realm that rose where none was.</summary>
    None,
    /// <summary>Its people had filled their land.</summary>
    Land,
    /// <summary>Its woods were gone.</summary>
    Timber,
    /// <summary>It had no copper or iron, and the other had.</summary>
    Metal,
    /// <summary>They held to another faith.</summary>
    Faith,
    /// <summary>A ruler who loved war.</summary>
    Glory,
    /// <summary>What the other's house once did to theirs (<see cref="Wrong"/>).</summary>
    Revenge,
    /// <summary>Harvests failed.</summary>
    Hunger,
    /// <summary>The seat was too far away to rule them.</summary>
    Distance,
    /// <summary>They had been conquered and never forgot it.</summary>
    Conquest,
    /// <summary>A poor ruler.</summary>
    Misrule,
    /// <summary>More than one claimed the throne.</summary>
    Throne,
    /// <summary>They were another people, with a tongue of their own.</summary>
    Tongue,
    /// <summary>They paid tribute, and would no longer.</summary>
    Freedom,
    /// <summary>The other's markets and the tolls they bring.</summary>
    Trade,
    /// <summary>Taxes, or coins that were not worth what they said.</summary>
    Taxes,
    /// <summary>Too many of them were not free.</summary>
    Bondage,
    /// <summary>Armies and raiders came too often.</summary>
    Safety,
    /// <summary>To bring all who speak one tongue under one ruler.</summary>
    Unity,
}

/// <summary>What a realm came to.</summary>
public enum Fate : byte
{
    /// <summary>It lasts to the end of history.</summary>
    Lasts,
    /// <summary>Another took the last of it.</summary>
    Conquered,
    /// <summary>It fell apart, and no one ruled there for a while.</summary>
    Collapsed,
    /// <summary>Its last ruler left it to the ruler of another, by marriage or as its lord.</summary>
    Joined,
}

/// <summary>Who holds power in a realm, once its people build strongholds; before that all have chiefs.</summary>
public enum Order : byte
{
    /// <summary>A ruler and their house.</summary>
    Crown,
    /// <summary>A city that chooses its first citizen.</summary>
    Republic,
    /// <summary>Its priests.</summary>
    Temple,
}

/// <summary>What a ruler was to the one before.</summary>
public enum Kin : byte
{
    /// <summary>None: the first, or one who took the throne. Their house begins with them.</summary>
    None,
    /// <summary>A son or daughter.</summary>
    Child,
    /// <summary>A brother or sister.</summary>
    Sibling,
    /// <summary>A cousin, nephew or niece.</summary>
    Cousin,
    /// <summary>None, but chosen.</summary>
    Chosen,
}

/// <summary>How a ruler's time ended.</summary>
public enum Death : byte
{
    /// <summary>In bed.</summary>
    Natural,
    /// <summary>In battle.</summary>
    Battle,
    /// <summary>By murder.</summary>
    Murder,
    /// <summary>Not by death: they were overthrown.</summary>
    Overthrown,
    /// <summary>Not at all: their realm ended, or history did.</summary>
    None,
}

/// <summary>What a realm is remembered for.</summary>
public enum Renown : byte
{
    /// <summary>Its fields.</summary>
    Grain,
    /// <summary>Its herds and horses.</summary>
    Herds,
    /// <summary>Its ships and fisheries.</summary>
    Seafaring,
    /// <summary>Its timber and carpenters.</summary>
    Timber,
    /// <summary>Its copper and bronze.</summary>
    Bronze,
    /// <summary>Its iron and smiths.</summary>
    Iron,
    /// <summary>Its silver and gold.</summary>
    Treasure,
    /// <summary>Its conquests.</summary>
    War,
    /// <summary>What it found out before anyone else.</summary>
    Learning,
    /// <summary>The faith that began there.</summary>
    Faith,
    /// <summary>Its markets and merchants.</summary>
    Trade,
}

/// <summary>What a ruler was best at, or that it was nothing.</summary>
public enum Gift : byte
{
    /// <summary>War.</summary>
    Warrior,
    /// <summary>Ruling.</summary>
    Wise,
    /// <summary>Faith.</summary>
    Pious,
    /// <summary>Nothing much.</summary>
    Weak,
}

/// <summary>What a ruler wants most.</summary>
public enum Aim : byte
{
    /// <summary>They ruled too short a time for anyone to know.</summary>
    None,
    /// <summary>To keep what they have.</summary>
    Keep,
    /// <summary>To make another pay for what it did.</summary>
    Vengeance,
    /// <summary>To rule more than they were left: a tenth, and some land besides.</summary>
    Conquest,
    /// <summary>To leave a great work behind.</summary>
    Build,
    /// <summary>To see their markets grow by half.</summary>
    Riches,
    /// <summary>To pay tribute no longer.</summary>
    Freedom,
    /// <summary>To hold the place where their faith began.</summary>
    HolyPlace,
    /// <summary>To join another realm of their people to their own.</summary>
    Unity,
    /// <summary>To be safe from a stronger neighbour.</summary>
    Safety,
}

/// <summary>What one house did to another, the worst last.</summary>
public enum Wrong : byte
{
    /// <summary>Nothing.</summary>
    None,
    /// <summary>It ruled them, until they broke away.</summary>
    Rule,
    /// <summary>It took land.</summary>
    Land,
    /// <summary>It broke away.</summary>
    Rebellion,
    /// <summary>It was a friend, and did not come when the other was attacked.</summary>
    Abandoned,
    /// <summary>Its army killed their ruler.</summary>
    Slain,
    /// <summary>It took their seat.</summary>
    Sack,
    /// <summary>It was a friend, and attacked them.</summary>
    Betrayal,
    /// <summary>It had their ruler murdered.</summary>
    Murder,
}

/// <summary>What a faith reveres: whatever is great where it began.</summary>
public enum Reveres : byte
{
    /// <summary>The sea.</summary>
    Sea,
    /// <summary>A river.</summary>
    River,
    /// <summary>The mountains.</summary>
    Mountain,
    /// <summary>The fire in a volcano.</summary>
    Fire,
    /// <summary>The forest.</summary>
    Forest,
    /// <summary>The sun.</summary>
    Sun,
    /// <summary>The sky and its storms.</summary>
    Sky,
    /// <summary>The dead.</summary>
    Ancestors,
}

/// <summary>One who ruled a realm.</summary>
/// <param name="Name">Their name, with a number if others there bore it before.</param>
/// <param name="From">The year they came to rule.</param>
/// <param name="Born">The year they were born.</param>
/// <param name="Kin">What they were to the one before.</param>
/// <param name="Gift">What they were best at.</param>
/// <param name="Faith">Their faith, or -1.</param>
/// <param name="Rose">Why the one before was overthrown, if so.</param>
public sealed record Ruler(string Name, int From, int Born, Kin Kin, Gift Gift, int Faith, Reason Rose)
{
    /// <summary>How their time ended.</summary>
    public Death Death { get; internal set; } = Death.None;

    /// <summary>How many parts in a hundred of what their people made they took, at most.</summary>
    public int Tax { get; internal set; }

    /// <summary>Which ruler of the realm was their father or mother, or -1.</summary>
    public int Parent { get; internal init; } = -1;

    /// <summary>Their children, eldest first.</summary>
    public IReadOnlyList<Child> Children => Brood;

    /// <summary>What they want most.</summary>
    public Aim Aim { get; internal set; }

    /// <summary>The realm it is about, or -1.</summary>
    public int Target { get; internal set; } = -1;

    /// <summary>How many rulers before them wanted it and died without it.</summary>
    public int Sworn { get; internal set; }

    /// <summary>The year they got it, or 0.</summary>
    public int Done { get; internal set; }

    /// <summary>The realm that killed them, in battle or by murder; their own if their kin did; or -1.</summary>
    public int By { get; internal set; } = -1;

    internal List<Child> Brood { get; } = [];
}

/// <summary>A child of a ruler. One who came to rule has the same year of birth as that <see cref="Ruler"/>.</summary>
/// <param name="Born">The year they were born.</param>
public sealed record Child(int Born)
{
    /// <summary>The year they died, or would have.</summary>
    public int Died { get; internal set; }

    /// <summary>The realm whose ruling house they married into, or -1.</summary>
    public int To { get; internal set; } = -1;

    /// <summary>The year they did.</summary>
    public int Wed { get; internal set; }
}

/// <summary>A people that has come to rule itself.</summary>
/// <param name="Name">Its name.</param>
/// <param name="Seat">The map cell it began in.</param>
/// <param name="Folk">The people who founded it.</param>
/// <param name="Founded">The year it began.</param>
/// <param name="Parent">The realm it broke away from, or -1.</param>
/// <param name="Reason">Why it broke away.</param>
public sealed record Realm(string Name, int Seat, int Folk, int Founded, int Parent, Reason Reason)
{
    /// <summary>The year it ended, or <see cref="History.Years"/>.</summary>
    public int Ended { get; internal set; } = History.Years;

    /// <summary>How it ended.</summary>
    public Fate Fate { get; internal set; }

    /// <summary>The realm that conquered or inherited it, or -1.</summary>
    public int By { get; internal set; } = -1;

    /// <summary>Why it fell apart.</summary>
    public Reason Why { get; internal set; }

    /// <summary>Who holds power in it.</summary>
    public Order Order { get; internal set; }

    /// <summary>What it is known for.</summary>
    public Renown Renown { get; internal set; }

    /// <summary>Its rulers, in order.</summary>
    public IReadOnlyList<Ruler> Rulers => Line;

    /// <summary>Where its seat went, in order.</summary>
    public IReadOnlyList<Move> Moves => Seats;

    internal List<Ruler> Line { get; } = [];
    internal List<Move> Seats { get; } = [];
}

/// <summary>A realm's seat goes to another town.</summary>
/// <param name="Year">When.</param>
/// <param name="Cell">To which map cell.</param>
/// <param name="Reason">Why: distance, trade, safety, or conquest if the old one was lost.</param>
public sealed record Move(int Year, int Cell, Reason Reason);

/// <summary>A war, begun by the ruler of <paramref name="Attacker"/> in the year <paramref name="From"/>.</summary>
/// <param name="Attacker">The realm that began it.</param>
/// <param name="Defender">The realm it was begun against.</param>
/// <param name="From">Its first year.</param>
/// <param name="Reason">Why.</param>
public sealed record War(int Attacker, int Defender, int From, Reason Reason)
{
    /// <summary>Realms that fought beside the attacker.</summary>
    public IReadOnlyList<int> With => Friends;

    /// <summary>Realms that fought beside the defender.</summary>
    public IReadOnlyList<int> Against => Foes;

    internal List<int> Friends { get; } = [];
    internal List<int> Foes { get; } = [];

    /// <summary>Its last year.</summary>
    public int To { get; internal set; } = History.Years;

    /// <summary>Map cells the attacker had won by then, less those it had lost.</summary>
    public int Won { get; internal set; }

    /// <summary>How many died of it.</summary>
    public int Dead { get; internal set; }

    /// <summary>The worst the attacker held against the defender when it began.</summary>
    public Wrong Wrong { get; internal init; }

    /// <summary>The year that was done, or 0.</summary>
    public int Since { get; internal init; }

    /// <summary>Whether the attacker was the defender's friend until then.</summary>
    public bool Broken { get; internal init; }

    /// <summary>The most soldiers for hire that one side paid.</summary>
    public int Hired { get; internal set; }

    /// <summary>Its deadliest battle, if any was fought.</summary>
    public Battle? Greatest { get; internal set; }
}

/// <summary>A battle.</summary>
/// <param name="Year">When.</param>
/// <param name="Cell">Where.</param>
/// <param name="Dead">How many died.</param>
public sealed record Battle(int Year, int Cell, int Dead);

/// <summary>A faith.</summary>
/// <param name="Name">The name it gives what it reveres.</param>
/// <param name="Reveres">What that is.</param>
/// <param name="Cell">Where it began.</param>
/// <param name="Founded">When.</param>
/// <param name="Parent">The faith it broke away from, or -1.</param>
public sealed record Faith(string Name, Reveres Reveres, int Cell, int Founded, int Parent)
{
    /// <summary>How many a year walked to where it began, by century.</summary>
    public IReadOnlyList<int> Pilgrims => Crowds;

    internal int[] Crowds { get; } = new int[History.Years / History.Frame];
}

/// <summary>A mine, from the year it was opened to the year it was worked out or left.</summary>
/// <param name="Cell">Where it is.</param>
/// <param name="Metal">What it yields.</param>
/// <param name="Opened">Its first year.</param>
/// <param name="Closed">Its last.</param>
/// <param name="Tonnes">What it yielded in all.</param>
public sealed record Mine(int Cell, Metal Metal, int Opened, int Closed, int Tonnes);

/// <summary>What struck.</summary>
public enum Blow : byte
{
    /// <summary>A plague.</summary>
    Plague,
    /// <summary>A volcano erupted.</summary>
    Eruption,
    /// <summary>Harvests failed a whole realm.</summary>
    Famine,
    /// <summary>The ground shook.</summary>
    Earthquake,
    /// <summary>A river rose.</summary>
    Flood,
    /// <summary>A realm's seat was stormed and burnt.</summary>
    Sack,
    /// <summary>Raiders came over the border or the sea.</summary>
    Raid,
    /// <summary>A volcano's ash dimmed the sun for years.</summary>
    Winter,
    /// <summary>Soldiers for hire plundered the land when no one paid them any more.</summary>
    Company,
}

/// <summary>A disaster that killed many.</summary>
/// <param name="Year">When.</param>
/// <param name="Cell">Where it began.</param>
/// <param name="Blow">What it was.</param>
/// <param name="Dead">How many died.</param>
public sealed record Disaster(int Year, int Cell, Blow Blow, int Dead);

/// <summary>A lake behind a landslide or lava that dammed a valley.</summary>
/// <param name="Cell">Where.</param>
/// <param name="From">The year the dam came down.</param>
/// <param name="Lava">Whether lava dammed it.</param>
public sealed record Lake(int Cell, int From, bool Lava)
{
    /// <summary>The year its dam burst, or it had silted up; <see cref="History.Years"/> if it is still there.</summary>
    public int To { get; internal set; }

    /// <summary>How many drowned down the valley when the dam burst.</summary>
    public int Dead { get; internal set; }

    /// <summary>How many lived where its water stands, and had to leave.</summary>
    public int Homeless { get; internal init; }
}

/// <summary>What is carried from those who have it to those who lack it.</summary>
public enum Good : byte
{
    /// <summary>Volcanic glass, for blades before there was metal.</summary>
    Obsidian,
    /// <summary>Grain, for towns.</summary>
    Grain,
    /// <summary>Timber.</summary>
    Timber,
    /// <summary>Salt, from the sea or a spring.</summary>
    Salt,
    /// <summary>Copper.</summary>
    Copper,
    /// <summary>Iron.</summary>
    Iron,
    /// <summary>Silver and gold.</summary>
    Silver,
    /// <summary>Furs from the cold woods.</summary>
    Furs,
    /// <summary>Spices and dyes from the hot woods.</summary>
    Spices,
    /// <summary>Wine.</summary>
    Wine,
    /// <summary>Coal, to those whose wood is gone.</summary>
    Coal,
    /// <summary>Amber, that cold seas wash up.</summary>
    Amber,
    /// <summary>Gems.</summary>
    Gems,
}

/// <summary>A town that lives off the trade that passes.</summary>
/// <param name="Cell">Where.</param>
/// <param name="From">The year it became one.</param>
/// <param name="Good">What was traded there most.</param>
/// <param name="Port">Whether it lives off ships.</param>
/// <param name="Bought">What its own people bought most.</param>
public sealed record Market(int Cell, int From, Good Good, bool Port, Good Bought)
{
    /// <summary>The year trade left it, or <see cref="History.Years"/>.</summary>
    public int To { get; internal set; } = History.Years;

    /// <summary>The year silt from the fields up the river closed its harbour, or 0.</summary>
    public int Silted { get; internal set; }
}

/// <summary>A stretch of a busy trade route, between two cells side by side.</summary>
/// <param name="A">The one.</param>
/// <param name="B">The other.</param>
/// <param name="From">Since when.</param>
/// <param name="Good">What was carried there most.</param>
public sealed record Route(int A, int B, int From, Good Good)
{
    /// <summary>Until when.</summary>
    public int To { get; internal set; } = History.Years;
}

/// <summary>A people with a tongue of its own.</summary>
/// <param name="Name">What it calls itself.</param>
/// <param name="Cell">Where it began.</param>
/// <param name="Founded">When.</param>
/// <param name="Parent">The people it grew apart from, or -1.</param>
public sealed record Folk(string Name, int Cell, int Founded, int Parent);

/// <summary>Tribute that realm <paramref name="Vassal"/> paid to realm <paramref name="Lord"/> from the year <paramref name="From"/>.</summary>
public sealed record Bond(int Vassal, int Lord, int From)
{
    /// <summary>The year it ended.</summary>
    public int To { get; internal set; } = History.Years;
}

/// <summary>A rising that was put down.</summary>
/// <param name="Year">When.</param>
/// <param name="Cell">Where it began.</param>
/// <param name="Realm">Against whose ruler.</param>
/// <param name="Reason">Why.</param>
/// <param name="Dead">How many died.</param>
public sealed record Revolt(int Year, int Cell, int Realm, Reason Reason, int Dead);

/// <summary>Free towns that stand together from the year <paramref name="From"/> on.</summary>
public sealed record League(int From)
{
    /// <summary>The realms in it, in the order they joined.</summary>
    public IReadOnlyList<int> Realms => Towns;

    internal List<int> Towns { get; } = [];

    /// <summary>The year fewer than two were left.</summary>
    public int To { get; internal set; } = History.Years;
}

/// <summary>What a ruler set down for their realm.</summary>
public enum Edict : byte
{
    /// <summary>Laws, in writing.</summary>
    Laws,
    /// <summary>Its first coins.</summary>
    Coins,
    /// <summary>Less silver in its coins, to pay for a war.</summary>
    Debased,
}

/// <summary>What a ruler set down.</summary>
/// <param name="What">What.</param>
/// <param name="Year">When.</param>
/// <param name="Realm">For which realm.</param>
/// <param name="Ruler">Which of its rulers.</param>
public sealed record Decree(Edict What, int Year, int Realm, int Ruler);

/// <summary>What people found out, in the order they mostly do.</summary>
public enum Invention : byte
{
    /// <summary>Sowing and reaping.</summary>
    Farming,
    /// <summary>Fired pots.</summary>
    Pottery,
    /// <summary>The loom.</summary>
    Weaving,
    /// <summary>The ox-drawn plough.</summary>
    Plough,
    /// <summary>The wheel.</summary>
    Wheel,
    /// <summary>The sail.</summary>
    Sail,
    /// <summary>Bronze.</summary>
    Bronze,
    /// <summary>Writing.</summary>
    Writing,
    /// <summary>Riding horses.</summary>
    Riding,
    /// <summary>A calendar.</summary>
    Calendar,
    /// <summary>Iron from ore.</summary>
    Iron,
    /// <summary>Coins.</summary>
    Coins,
    /// <summary>The arch.</summary>
    Arch,
    /// <summary>The water mill.</summary>
    WaterMill,
    /// <summary>Glass blowing.</summary>
    Glass,
    /// <summary>The heavy plough.</summary>
    HeavyPlough,
    /// <summary>Paper.</summary>
    Paper,
    /// <summary>The compass.</summary>
    Compass,
    /// <summary>The windmill.</summary>
    Windmill,
    /// <summary>Stone castles.</summary>
    Castle,
    /// <summary>The mechanical clock.</summary>
    Clock,
    /// <summary>The blast furnace.</summary>
    BlastFurnace,
}

/// <summary>The first time anyone in the world found something out.</summary>
/// <param name="What">What.</param>
/// <param name="Year">When.</param>
/// <param name="Cell">Where.</param>
/// <param name="Realm">In which realm, or -1.</param>
public sealed record Discovery(Invention What, int Year, int Cell, int Realm);

/// <summary>What a ruler had built.</summary>
public enum Work : byte
{
    /// <summary>A ring of standing stones.</summary>
    Stones,
    /// <summary>A mound over a ruler's grave.</summary>
    Mound,
    /// <summary>A temple.</summary>
    Temple,
    /// <summary>Walls around the seat.</summary>
    Walls,
    /// <summary>Canals that water the fields.</summary>
    Canal,
    /// <summary>A paved road through the realm.</summary>
    Road,
    /// <summary>A harbour with a light.</summary>
    Harbour,
    /// <summary>A library.</summary>
    Library,
    /// <summary>A fort where raiders or armies come through.</summary>
    Fort,
}

/// <summary>A great work.</summary>
/// <param name="What">What it is.</param>
/// <param name="Year">When it was finished.</param>
/// <param name="Cell">Where it stands.</param>
/// <param name="Realm">Whose ruler had it built.</param>
/// <param name="Ruler">Which of its rulers.</param>
public sealed record Monument(Work What, int Year, int Cell, int Realm, int Ruler)
{
    /// <summary>The year people carried its stones off for their houses, or 0.</summary>
    public int Robbed { get; internal set; }

    /// <summary>The years in which it was finished in a greater form, at most three: a temple or a fort.</summary>
    public IReadOnlyList<int> Raised => Greater;

    internal List<int> Greater { get; } = [];

    internal double Labour { get; set; } // years of work done towards the next

    internal int Last => Greater.Count > 0 ? Greater[^1] : Year;
}

/// <summary>From <paramref name="Year"/> on, map cell <paramref name="Cell"/> belongs to <paramref name="To"/> (-1: to none): a realm, a faith or a people.</summary>
public readonly record struct Change(int Cell, int Year, int To);

/// <summary>
/// All that happened in a world (D-066), from the first wanderers to the last year. It is decided once, by decades, and the map
/// then shows any year of it. Fields per map cell are kept every <see cref="Frame"/> years, the first in year 0.
/// </summary>
public sealed class History
{
    /// <summary>The last year.</summary>
    public const int Years = 10_000;

    /// <summary>Years it moves on at a time.</summary>
    public const int Step = 10;

    /// <summary>Years between two frames.</summary>
    public const int Frame = 100;

    /// <summary>The last age: the most a people's craft can be.</summary>
    public const int HighAge = 5;

    /// <summary>How many live in each cell, by frame: 0.8 times the square root of their number.</summary>
    public required IReadOnlyList<byte[]> People { get; init; }

    /// <summary>
    /// How far each cell's people have come, by frame: 25 times the ages behind them (0 wanderers, 1 farmers, 2 villages, 3
    /// strongholds, 4 kingdoms, 5 the high age).
    /// </summary>
    public required IReadOnlyList<byte[]> Craft { get; init; }

    /// <summary>Full-grown trees in each cell, by frame: 0.05 times the square root of their number.</summary>
    public required IReadOnlyList<byte[]> Trees { get; init; }

    /// <summary>How many in a hundred of each cell's people were not free, by frame.</summary>
    public required IReadOnlyList<byte[]> Bound { get; init; }

    /// <summary>How much warmer than usual it was, by frame, °C.</summary>
    public required IReadOnlyList<double> Warmth { get; init; }

    /// <summary>Every change of ruler, by cell and then by year.</summary>
    public required IReadOnlyList<Change> Rules { get; init; }

    /// <summary>Every change of faith, by cell and then by year.</summary>
    public required IReadOnlyList<Change> Beliefs { get; init; }

    /// <summary>Every change of tongue, by cell and then by year.</summary>
    public required IReadOnlyList<Change> Tongues { get; init; }

    /// <summary>The realms, in order of their founding.</summary>
    public required IReadOnlyList<Realm> Realms { get; init; }

    /// <summary>The wars, in order.</summary>
    public required IReadOnlyList<War> Wars { get; init; }

    /// <summary>Who paid tribute to whom, in order.</summary>
    public required IReadOnlyList<Bond> Bonds { get; init; }

    /// <summary>The great risings that were put down, in order.</summary>
    public required IReadOnlyList<Revolt> Revolts { get; init; }

    /// <summary>The leagues of free towns, in order.</summary>
    public required IReadOnlyList<League> Leagues { get; init; }

    /// <summary>What rulers set down, in order.</summary>
    public required IReadOnlyList<Decree> Decrees { get; init; }

    /// <summary>The faiths, in order.</summary>
    public required IReadOnlyList<Faith> Faiths { get; init; }

    /// <summary>The peoples, in order.</summary>
    public required IReadOnlyList<Folk> Folks { get; init; }

    /// <summary>What was found out, in order.</summary>
    public required IReadOnlyList<Discovery> Discoveries { get; init; }

    /// <summary>The great works, in order.</summary>
    public required IReadOnlyList<Monument> Monuments { get; init; }

    /// <summary>The mines, in the order they closed.</summary>
    public required IReadOnlyList<Mine> Mines { get; init; }

    /// <summary>The disasters, in order.</summary>
    public required IReadOnlyList<Disaster> Disasters { get; init; }

    /// <summary>The lakes that landslides and lava dammed, in order.</summary>
    public required IReadOnlyList<Lake> Lakes { get; init; }

    /// <summary>The market towns and trading ports, in order.</summary>
    public required IReadOnlyList<Market> Markets { get; init; }

    /// <summary>The trade routes, a stretch at a time, in order.</summary>
    public required IReadOnlyList<Route> Routes { get; init; }

    /// <summary>Every cell whose people lived in villages or better while a realm was ruled from it or it had a market, by number.</summary>
    public IReadOnlyList<Centre> Centres
    {
        get
        {
            var cells = new SortedSet<int>();
            void Add(int cell, int from, int to)
            {
                for (int f = (from + Frame - 1) / Frame; f <= to / Frame; f++)
                {
                    _ = Craft[f][cell] >= 62 && cells.Add(cell);
                }
            }
            foreach (Realm realm in Realms)
            {
                (int seat, int since) = (realm.Seat, realm.Founded);
                foreach (Move move in realm.Moves)
                {
                    Add(seat, since, move.Year);
                    (seat, since) = (move.Cell, move.Year);
                }
                Add(seat, since, realm.Ended);
            }
            foreach (Market market in Markets)
            {
                Add(market.Cell, market.From, market.To);
            }
            return [.. cells.Select(c => new Centre(c, People.Max(now => now[c] / 0.8 * now[c] / 0.8), Markets.Any(market => market.Cell == c && market.Port)))];
        }
    }

    /// <summary>By frame: how far each of the world's deltas reached, as a share of what it does at the end.</summary>
    public required IReadOnlyList<double[]> Deltas { get; init; }
}
