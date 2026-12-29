using System.ComponentModel;

namespace Chronicler.Export.Contract;

/// <summary>What happened in a world, but for the fields per cell that follow it in the file (<see cref="HistoryExporter"/>).</summary>
[Description("What happened in a world (GET /api/worlds/{seed}/history). Reasons: 0 none, 1 land, 2 timber, 3 metal, 4 faith, 5 glory, 6 revenge, 7 hunger, 8 distance, 9 conquest, 10 misrule.")]
public sealed record HistoryDocument(
    [property: Description("The last year.")] int Years,
    [property: Description("Years between two frames of the fields per cell.")] int Frame,
    [property: Description("Years between two moments at which land changes hands.")] int Step,
    [property: Description("Realms, in order of their founding.")] RealmInfo[] Realms,
    [property: Description("Wars, in order.")] WarInfo[] Wars,
    [property: Description("Faiths, in order.")] FaithInfo[] Faiths,
    [property: Description("Mines, in the order they closed.")] MineInfo[] Mines,
    [property: Description("Plagues and eruptions, in order.")] DisasterInfo[] Disasters);

/// <summary>A realm.</summary>
[Description("A realm.")]
public sealed record RealmInfo(
    [property: Description("Its name.")] string Name,
    [property: Description("The cell it began in.")] int Seat,
    [property: Description("The year it began.")] int Founded,
    [property: Description("The realm it broke away from, or -1.")] int Parent,
    [property: Description("Why it broke away.")] int Reason,
    [property: Description("The year it ended, or the last year.")] int Ended,
    [property: Description("How: 0 it lasts, 1 conquered, 2 fell apart.")] int Fate,
    [property: Description("The realm that conquered it, or -1.")] int By,
    [property: Description("Why it was conquered or fell apart.")] int Why,
    [property: Description("What it is known for: 0 grain, 1 herds, 2 seafaring, 3 timber, 4 bronze, 5 iron, 6 treasure, 7 war, 8 learning, 9 faith.")] int Renown,
    [property: Description("Its rulers, in order.")] RulerInfo[] Rulers);

/// <summary>A ruler.</summary>
[Description("A ruler.")]
public sealed record RulerInfo(
    [property: Description("Their name.")] string Name,
    [property: Description("The year they came to rule.")] int From,
    [property: Description("What they were best at: 0 war, 1 ruling, 2 faith, 3 nothing.")] int Gift,
    [property: Description("Their faith, or -1.")] int Faith,
    [property: Description("Why the one before was overthrown, if so.")] int Rose);

/// <summary>A war.</summary>
[Description("A war.")]
public sealed record WarInfo(
    [property: Description("The realm that began it.")] int Attacker,
    [property: Description("The realm it was begun against.")] int Defender,
    [property: Description("Its first year.")] int From,
    [property: Description("Its last year.")] int To,
    [property: Description("Why it was begun.")] int Reason,
    [property: Description("Cells the attacker won, less those it lost.")] int Won,
    [property: Description("How many died of it.")] int Dead);

/// <summary>A faith.</summary>
[Description("A faith.")]
public sealed record FaithInfo(
    [property: Description("The name it gives what it reveres.")] string Name,
    [property: Description("What that is: 0 the sea, 1 a river, 2 mountains, 3 fire, 4 the forest, 5 the sun, 6 the sky, 7 ancestors.")] int Reveres,
    [property: Description("The cell it began in.")] int Cell,
    [property: Description("The year it began.")] int Founded,
    [property: Description("The faith it broke away from, or -1.")] int Parent);

/// <summary>A mine.</summary>
[Description("A mine.")]
public sealed record MineInfo(
    [property: Description("Its cell.")] int Cell,
    [property: Description("What it yields: 0 copper, 1 iron, 2 silver and gold.")] int Metal,
    [property: Description("Its first year.")] int Opened,
    [property: Description("Its last year.")] int Closed,
    [property: Description("What it yielded in all, tonnes.")] int Tonnes);

/// <summary>A plague or an eruption.</summary>
[Description("A plague, or an eruption.")]
public sealed record DisasterInfo(
    [property: Description("When.")] int Year,
    [property: Description("The cell it began in.")] int Cell,
    [property: Description("The volcano that erupted, or -1.")] int Volcano,
    [property: Description("How many died.")] int Dead);
