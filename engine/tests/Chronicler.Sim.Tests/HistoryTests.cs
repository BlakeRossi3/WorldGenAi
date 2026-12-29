using Chronicler.Core;
using Chronicler.Worldgen;

namespace Chronicler.Sim.Tests;

public class HistoryTests
{
    private static readonly History[] Histories = [.. new uint[] { 3, 42, 99 }.Select(seed => HistoryMaker.Make(WorldGenerator.Generate(new WorldSeed(seed))))];

    [Fact]
    public void The_first_people_have_only_a_campfire_and_few_realms_ever_reach_the_high_age()
    {
        foreach (History history in Histories)
        {
            Assert.InRange(history.People[0].Count(n => n > 0), 1, 40);
            Assert.All(history.Craft[0], craft => Assert.Equal(0, craft));
            Assert.DoesNotContain(history.Realms, r => r.Founded < 3000);
            // Not set anywhere: this is what comes of it.
            int[] rulers = Rulers(history);
            int high = Enumerable.Range(0, rulers.Length).Where(c => rulers[c] >= 0 && history.Craft[^1][c] >= 25 * History.HighAge).Select(c => rulers[c]).Distinct().Count();
            Assert.InRange(high, 0, history.Realms.Count / 10);
        }
    }

    [Fact]
    public void Nothing_begins_or_ends_without_a_reason()
    {
        foreach (History history in Histories)
        {
            Assert.All(history.Wars, war => Assert.True(war.Reason != Reason.None && war.From <= war.To && war.Attacker != war.Defender, $"{war}"));
            Assert.All(history.Realms, (realm, i) =>
            {
                Assert.Equal(realm.Parent >= 0, realm.Reason != Reason.None);
                Assert.Equal(realm.Fate != Fate.Lasts, realm.Why != Reason.None);
                Assert.Equal(realm.Fate == Fate.Conquered, realm.By >= 0);
                Assert.True(realm.Parent < i && realm.Founded <= realm.Ended, $"{realm}");
                Assert.Equal(realm.Founded, realm.Rulers[0].From);
            });
        }
    }

    [Fact]
    public void The_strong_take_over_the_weak()
    {
        foreach (History history in Histories)
        {
            Assert.True(history.Realms.Count(r => r.Fate == Fate.Conquered) > history.Realms.Count / 2);
            int[] lands = [.. Rulers(history).Where(r => r >= 0).GroupBy(r => r).Select(g => g.Count()).OrderDescending()];
            Assert.True(lands[0] > 100, $"the greatest realm has {lands[0]} cells");
        }
    }

    [Fact]
    public void Woods_shrink_where_people_crowd_and_never_outgrow_the_land()
    {
        foreach (History history in Histories)
        {
            double Trees(int frame) => history.Trees[frame].Sum(t => (double)t * t);
            Assert.InRange(Trees(40) / Trees(0), 0.9, 1);
            Assert.InRange(Trees(100) / Trees(0), 0.4, 0.95);
            Assert.All(history.Trees, frame => Assert.All(frame, (t, c) => Assert.True(t <= history.Trees[0][c])));
        }
    }

    [Fact]
    public void Those_who_have_land_are_there()
    {
        foreach (History history in Histories)
        {
            Assert.All(history.Rules, change => Assert.InRange(change.To, -1, history.Realms.Count - 1));
            Assert.All(history.Beliefs, change => Assert.InRange(change.To, 0, history.Faiths.Count - 1));
            int[] rulers = Rulers(history);
            Assert.All(rulers.Where(r => r >= 0), r => Assert.Equal(Fate.Lasts, history.Realms[r].Fate));
        }
    }

    private static int[] Rulers(History history)
    {
        int[] rulers = new int[history.People[0].Length];
        Array.Fill(rulers, -1);
        foreach (Change change in history.Rules)
        {
            rulers[change.Cell] = change.To;
        }
        return rulers;
    }
}
