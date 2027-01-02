using System.ComponentModel;

namespace Chronicler.Export.Contract;

/// <summary>What happened in a world, but for the fields per cell that follow it in the file (<see cref="HistoryExporter"/>).</summary>
[Description("What happened in a world (GET /api/worlds/{seed}/history). Reasons: 0 none, 1 land, 2 timber, 3 metal, 4 faith, 5 glory, 6 revenge, 7 hunger, 8 distance, 9 conquest, 10 misrule, 11 a disputed throne, 12 another tongue, 13 freedom from tribute, 14 trade, 15 taxes, 16 too many who were not free, 17 safety from armies and raiders, 18 to unite those of one tongue.")]
public sealed record HistoryDocument(
    [property: Description("The last year.")] int Years,
    [property: Description("Years between two frames of the fields per cell.")] int Frame,
    [property: Description("Years between two moments at which land changes hands.")] int Step,
    [property: Description("How much warmer than usual it was, by frame, °C.")] double[] Warmth,
    [property: Description("Realms, in order of their founding.")] RealmInfo[] Realms,
    [property: Description("Wars, in order.")] WarInfo[] Wars,
    [property: Description("Marriages between ruling houses, by realm.")] WeddingInfo[] Weddings,
    [property: Description("Who paid tribute to whom, in order.")] BondInfo[] Bonds,
    [property: Description("Great risings that were put down, in order.")] RevoltInfo[] Revolts,
    [property: Description("Leagues of free towns, in order.")] LeagueInfo[] Leagues,
    [property: Description("What rulers set down, in order.")] DecreeInfo[] Decrees,
    [property: Description("Faiths, in order.")] FaithInfo[] Faiths,
    [property: Description("Peoples, in order.")] FolkInfo[] Folks,
    [property: Description("What was found out, in order.")] DiscoveryInfo[] Discoveries,
    [property: Description("Great works, in order.")] MonumentInfo[] Monuments,
    [property: Description("Mines, in the order they closed.")] MineInfo[] Mines,
    [property: Description("Disasters, in order.")] DisasterInfo[] Disasters,
    [property: Description("Lakes that landslides and lava dammed, in order.")] LakeInfo[] Lakes,
    [property: Description("Towns that lived off trade, in order.")] MarketInfo[] Markets,
    [property: Description("Stretches of busy trade routes, five numbers each: the two cells it joins, its first and its last year, and what was carried there most.")] int[] Routes,
    [property: Description("By frame: how far each of the world's deltas reached, as a share of what it does at the end.")] double[][] Deltas);

/// <summary>A realm.</summary>
[Description("A realm.")]
public sealed record RealmInfo(
    [property: Description("Its name.")] string Name,
    [property: Description("The cell it began in.")] int Seat,
    [property: Description("The people who founded it.")] int Folk,
    [property: Description("The year it began.")] int Founded,
    [property: Description("The realm it broke away from, or -1.")] int Parent,
    [property: Description("Why it broke away.")] int Reason,
    [property: Description("The year it ended, or the last year.")] int Ended,
    [property: Description("How: 0 it lasts, 1 conquered, 2 fell apart, 3 joined another by inheritance.")] int Fate,
    [property: Description("The realm that conquered or inherited it, or -1.")] int By,
    [property: Description("Why it was conquered or fell apart.")] int Why,
    [property: Description("Who holds power, once it has strongholds: 0 a ruling house, 1 a city that chooses, 2 priests.")] int Order,
    [property: Description("What it is known for: 0 grain, 1 herds, 2 seafaring, 3 timber, 4 bronze, 5 iron, 6 treasure, 7 war, 8 learning, 9 faith, 10 its markets.")] int Renown,
    [property: Description("Where its seat went, in order.")] MoveInfo[] Moves,
    [property: Description("Its rulers, in order.")] RulerInfo[] Rulers);

/// <summary>A realm's seat goes to another town.</summary>
[Description("A realm's seat goes to another town.")]
public sealed record MoveInfo(
    [property: Description("When.")] int Year,
    [property: Description("To which cell.")] int Cell,
    [property: Description("Why: distance, the markets there, safety, or conquest if the old one was lost.")] int Reason);

/// <summary>A ruler.</summary>
[Description("A ruler.")]
public sealed record RulerInfo(
    [property: Description("Their name.")] string Name,
    [property: Description("The year they came to rule.")] int From,
    [property: Description("The year they were born.")] int Born,
    [property: Description("What they were to the one before: 0 none, 1 child, 2 sibling, 3 cousin, 4 chosen.")] int Kin,
    [property: Description("What they were best at: 0 war, 1 ruling, 2 faith, 3 nothing.")] int Gift,
    [property: Description("Their faith, or -1.")] int Faith,
    [property: Description("Why the one before was overthrown, if so.")] int Rose,
    [property: Description("How their time ended: 0 in bed, 1 in battle, 2 by murder, 3 overthrown, 4 with their realm.")] int Death,
    [property: Description("How many parts in a hundred of what their people made they took, at most.")] int Tax,
    [property: Description("Which ruler of the realm was their father or mother, or -1.")] int Parent,
    [property: Description("Their children, eldest first, two numbers each: how old they were when it was born, and how old it became, or would have. One who came to rule is a ruler born that year.")] int[] Children,
    [property: Description("What they wanted most: 0 no one knows, 1 to keep what they had, 2 vengeance, 3 to conquer, 4 to leave a great work, 5 rich markets, 6 to pay no tribute, 7 the place where their faith began, 8 to unite their people, 9 to be safe from a stronger neighbour.")] int Aim,
    [property: Description("The realm that was about, or -1.")] int Target,
    [property: Description("How many rulers before them had wanted it and died without it.")] int Sworn,
    [property: Description("The year they got it, or 0.")] int Done,
    [property: Description("The realm that killed them, their own if their kin did, or -1.")] int By);

/// <summary>A marriage between two ruling houses.</summary>
[Description("A marriage between two ruling houses.")]
public sealed record WeddingInfo(
    [property: Description("When.")] int Year,
    [property: Description("The realm whose ruler's child it was.")] int Realm,
    [property: Description("That ruler, by number in its line.")] int Ruler,
    [property: Description("The child, by number.")] int Child,
    [property: Description("The realm whose house it married into.")] int To);

/// <summary>A war.</summary>
[Description("A war.")]
public sealed record WarInfo(
    [property: Description("The realm that began it.")] int Attacker,
    [property: Description("The realm it was begun against.")] int Defender,
    [property: Description("Its first year.")] int From,
    [property: Description("Its last year.")] int To,
    [property: Description("Why it was begun.")] int Reason,
    [property: Description("Cells the attacker won, less those it lost.")] int Won,
    [property: Description("How many died of it.")] int Dead,
    [property: Description("The most soldiers for hire that one side paid.")] int Hired,
    [property: Description("Its deadliest battle: the year, the cell and how many died; empty if none was fought.")] int[] Battle,
    [property: Description("Realms beside the attacker.")] int[] With,
    [property: Description("Realms beside the defender.")] int[] Against,
    [property: Description("The worst the attacker held against the defender: 0 nothing, 1 it had ruled them, 2 took land, 3 broke away, 4 did not come to their help, 5 killed their ruler in battle, 6 took their seat, 7 betrayed them, 8 had their ruler murdered.")] int Wrong,
    [property: Description("The year that was done, or 0.")] int Since,
    [property: Description("Whether the attacker had been the defender's friend.")] bool Broken,
    [property: Description("If it was over trade: the defender's town that took toll of what the attacker's people bought, and the good most of that was; else empty.")] int[] Over);

/// <summary>Tribute.</summary>
[Description("Tribute one realm paid another.")]
public sealed record BondInfo(
    [property: Description("Who paid.")] int Vassal,
    [property: Description("To whom.")] int Lord,
    [property: Description("Its first year.")] int From,
    [property: Description("Its last year.")] int To);

/// <summary>A rising that was put down.</summary>
[Description("A rising that was put down.")]
public sealed record RevoltInfo(
    [property: Description("When.")] int Year,
    [property: Description("The cell it began in.")] int Cell,
    [property: Description("Against whose ruler.")] int Realm,
    [property: Description("Why.")] int Reason,
    [property: Description("How many died.")] int Dead);

/// <summary>A league of free towns.</summary>
[Description("A league of free towns.")]
public sealed record LeagueInfo(
    [property: Description("Its first year.")] int From,
    [property: Description("Its last year.")] int To,
    [property: Description("The realms in it, in the order they joined.")] int[] Realms);

/// <summary>What a ruler set down.</summary>
[Description("What a ruler set down for their realm.")]
public sealed record DecreeInfo(
    [property: Description("What: 0 laws in writing, 1 its first coins, 2 less silver in its coins.")] int What,
    [property: Description("When.")] int Year,
    [property: Description("The realm.")] int Realm,
    [property: Description("Which of its rulers.")] int Ruler);

/// <summary>A faith.</summary>
[Description("A faith.")]
public sealed record FaithInfo(
    [property: Description("The name it gives what it reveres.")] string Name,
    [property: Description("What that is: 0 the sea, 1 a river, 2 mountains, 3 fire, 4 the forest, 5 the sun, 6 the sky, 7 ancestors.")] int Reveres,
    [property: Description("The cell it began in.")] int Cell,
    [property: Description("The year it began.")] int Founded,
    [property: Description("The faith it broke away from, or -1.")] int Parent,
    [property: Description("How many a year walked to where it began, by century.")] int[] Pilgrims);

/// <summary>A people.</summary>
[Description("A people with a tongue of its own.")]
public sealed record FolkInfo(
    [property: Description("Its name.")] string Name,
    [property: Description("The cell it began in.")] int Cell,
    [property: Description("The year it began.")] int Founded,
    [property: Description("The people it grew apart from, or -1.")] int Parent);

/// <summary>A discovery.</summary>
[Description("The first time anyone in the world found something out.")]
public sealed record DiscoveryInfo(
    [property: Description("What: 0 farming, 1 pottery, 2 weaving, 3 the plough, 4 the wheel, 5 the sail, 6 bronze, 7 writing, 8 riding, 9 the calendar, 10 iron, 11 coins, 12 the arch, 13 the water mill, 14 glass, 15 the heavy plough, 16 paper, 17 the compass, 18 the windmill, 19 the castle, 20 the clock, 21 the blast furnace.")] int What,
    [property: Description("When.")] int Year,
    [property: Description("In which cell.")] int Cell,
    [property: Description("In which realm, or -1.")] int Realm);

/// <summary>A great work.</summary>
[Description("A great work a ruler had built.")]
public sealed record MonumentInfo(
    [property: Description("What: 0 standing stones, 1 a grave mound, 2 a temple, 3 walls, 4 a canal, 5 a road, 6 a harbour, 7 a library, 8 a fort.")] int What,
    [property: Description("When.")] int Year,
    [property: Description("Its cell.")] int Cell,
    [property: Description("The realm.")] int Realm,
    [property: Description("Which of its rulers.")] int Ruler,
    [property: Description("The year people carried its stones off for their houses, or 0.")] int Robbed,
    [property: Description("The years in which it was finished in a greater form, at most three: a temple or a fort.")] int[] Raised);

/// <summary>A mine.</summary>
[Description("A mine.")]
public sealed record MineInfo(
    [property: Description("Its cell.")] int Cell,
    [property: Description("What it yields: 0 copper, 1 iron, 2 silver and gold, 3 coal, 4 gems.")] int Metal,
    [property: Description("Its first year.")] int Opened,
    [property: Description("Its last year.")] int Closed,
    [property: Description("What it yielded in all, tonnes; for gems a rough measure.")] int Tonnes);

/// <summary>A disaster.</summary>
[Description("A disaster.")]
public sealed record DisasterInfo(
    [property: Description("When.")] int Year,
    [property: Description("The cell it began in.")] int Cell,
    [property: Description("What it was: 0 plague, 1 eruption, 2 famine, 3 earthquake, 4 flood, 5 a seat sacked in war, 6 raiders, 7 a volcano's ash dimmed the sun, 8 soldiers for hire whom no one paid.")] int Blow,
    [property: Description("How many died.")] int Dead);

/// <summary>A lake behind a landslide or lava that dammed a valley.</summary>
[Description("A lake behind a landslide or lava that dammed a valley.")]
public sealed record LakeInfo(
    [property: Description("The cell it lies in.")] int Cell,
    [property: Description("The year the dam came down.")] int From,
    [property: Description("The year its dam burst or it had silted up; the last year if it is still there.")] int To,
    [property: Description("How many drowned down the valley.")] int Dead,
    [property: Description("How many lived where its water stands, and had to leave.")] int Homeless,
    [property: Description("Whether lava dammed it.")] bool Lava);

/// <summary>A town that lives off the trade that passes.</summary>
[Description("A town that lives off the trade that passes.")]
public sealed record MarketInfo(
    [property: Description("Its cell.")] int Cell,
    [property: Description("The year it became one.")] int From,
    [property: Description("The year trade left it; the last year if it never did.")] int To,
    [property: Description("What was traded there most: 0 obsidian, 1 grain, 2 timber, 3 salt, 4 copper, 5 iron, 6 silver and gold, 7 furs, 8 spices and dyes, 9 wine, 10 coal, 11 amber, 12 gems.")] int Good,
    [property: Description("Whether it lives off ships.")] bool Port,
    [property: Description("The year silt from the fields up the river closed its harbour, or 0.")] int Silted,
    [property: Description("What its own people bought most, as Good.")] int Bought);
