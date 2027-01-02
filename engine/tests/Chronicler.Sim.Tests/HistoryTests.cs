using Chronicler.Core;
using Chronicler.Peoples;
using Chronicler.Worldgen;

namespace Chronicler.Sim.Tests;

public class HistoryTests
{
    private static readonly GeneratedWorld[] Worlds = [.. new uint[] { 3, 42, 99 }.Select(seed => WorldGenerator.Generate(new WorldSeed(seed)))];
    private static readonly History[] Histories = [.. Worlds.Select(HistoryMaker.Make)];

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
                Assert.Equal(realm.Fate is Fate.Conquered or Fate.Joined, realm.By >= 0);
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
            Assert.True(history.Realms.Count(r => r.Fate is Fate.Conquered or Fate.Joined) > history.Realms.Count / 2);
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
            // Lords keep some to hunt in, however many crowd around.
            int[] rulers = Rulers(history), kept = [.. Enumerable.Range(0, rulers.Length).Where(c => rulers[c] >= 0 && history.Craft[^1][c] >= 75 && history.Trees[0][c] > 20)];
            Assert.True(kept.Count(c => Math.Pow(history.Trees[^1][c] / (double)history.Trees[0][c], 2) > 0.03) > 0.95 * kept.Length, $"{kept.Length}");
        }
    }

    [Fact]
    public void Those_who_have_land_are_there()
    {
        foreach (History history in Histories)
        {
            Assert.All(history.Rules, change => Assert.InRange(change.To, -1, history.Realms.Count - 1));
            Assert.All(history.Beliefs, change => Assert.InRange(change.To, 0, history.Faiths.Count - 1));
            Assert.All(history.Tongues, change => Assert.InRange(change.To, 0, history.Folks.Count - 1));
            int[] rulers = Rulers(history);
            Assert.All(rulers.Where(r => r >= 0), r => Assert.Equal(Fate.Lasts, history.Realms[r].Fate));
        }
    }

    [Fact]
    public void Rulers_live_and_die_as_real_ones_did()
    {
        // Europe's monarchs from 600 to 1800 ruled 14.5 years on average, and 15% were murdered (Eisner; docs/SIMULATION.md).
        Ruler[] all = [.. Histories.SelectMany(h => h.Realms).SelectMany(r => r.Rulers)];
        double years = Histories.SelectMany(h => h.Realms).Sum(r => r.Ended - r.Founded);
        Assert.InRange(years / all.Length, 12, 18);
        Assert.InRange(all.Count(r => r.Death == Death.Murder) / (double)all.Count(r => r.Death != Death.None), 0.12, 0.2);
        Assert.All(Histories.SelectMany(h => h.Realms), realm => Assert.All(realm.Rulers.Zip(realm.Rulers.Skip(1)), pair =>
        {
            Assert.True(pair.First.From <= pair.Second.From && pair.Second.Born <= pair.Second.From, $"{pair}");
            Assert.True(pair.Second.Kin != Kin.Child || pair.Second.Born > pair.First.Born + 14, $"{pair}");
        }));
    }

    [Fact]
    public void Heirs_are_living_children_of_their_house_and_half_of_all_children_die_young()
    {
        List<int> lives = [];
        foreach (History history in Histories)
        {
            foreach (Realm realm in history.Realms)
            {
                for (int k = 0; k < realm.Rulers.Count; k++)
                {
                    Ruler ruler = realm.Rulers[k];
                    if (ruler.Parent >= 0)
                    {
                        // A child follows their parent, a sibling another child of the same one; some in the year their parent died.
                        Assert.True(ruler.Parent < k && ruler.Kin == (ruler.Parent == k - 1 ? Kin.Child : Kin.Sibling), $"{ruler}");
                        Assert.Contains(realm.Rulers[ruler.Parent].Children, child => child.Born == ruler.Born && child.Born <= ruler.From && child.Died >= ruler.From);
                    }
                    foreach (Child child in ruler.Children)
                    {
                        lives.Add(child.Died - child.Born);
                        Assert.True(child.To < 0 || (child.Wed >= child.Born + 15 && child.Wed <= child.Died && history.Realms[child.To].Founded <= child.Wed), $"{child}");
                    }
                }
            }
        }
        // Volk and Atkinson: 27% die in their first year, 49% before 15 (docs/SIMULATION.md).
        Assert.InRange(lives.Count(years => years < 1) / (double)lives.Count, 0.25, 0.29);
        Assert.InRange(lives.Count(years => years < 15) / (double)lives.Count, 0.46, 0.52);
    }

    [Fact]
    public void Those_who_pay_tribute_are_the_weaker_and_do_not_pay_themselves()
    {
        foreach (History history in Histories)
        {
            Assert.All(history.Bonds, bond => Assert.True(bond.Vassal != bond.Lord && bond.From <= bond.To && bond.To <= history.Realms[bond.Vassal].Ended + History.Step, $"{bond}"));
            Assert.All(history.Wars, war => Assert.Empty(war.With.Intersect(war.Against)));
            Assert.Equal(history.Discoveries.Count, history.Discoveries.Select(d => d.What).Distinct().Count());
        }
    }

    [Fact]
    public void Battles_are_fought_in_their_wars_and_forts_go_up_only_once_people_can_build_them()
    {
        foreach (History history in Histories)
        {
            Assert.All(history.Wars.Where(w => w.Greatest is not null), war =>
            {
                Assert.InRange(war.Greatest!.Year, war.From, war.To);
                Assert.True(war.Greatest.Dead <= war.Dead, $"{war}");
            });
            Assert.All(history.Monuments.Where(m => m.What == Work.Fort), fort => Assert.True(fort.Year >= history.Realms[fort.Realm].Founded && history.Craft[(fort.Year + History.Frame - 1) / History.Frame][fort.Cell] > 0, $"{fort}"));
        }
        Assert.Contains(Histories.SelectMany(h => h.Disasters), d => d.Blow == Blow.Raid);
    }

    [Fact]
    public void Most_dammed_lakes_burst_at_once_and_a_few_hold_for_centuries()
    {
        foreach (History history in Histories)
        {
            int[] held = [.. history.Lakes.Select(lake => lake.To - lake.From)];
            Assert.All(history.Lakes, lake => Assert.InRange(lake.To, lake.From, History.Years));
            Assert.InRange(held.Count(years => years == 0), 0.5 * held.Length, 0.85 * held.Length);
            Assert.Contains(held, years => years > 200);
            Assert.True(history.Lakes.Sum(lake => lake.Dead) > 0);
            Assert.All(history.Lakes.Where(lake => lake.Lava), lake => Assert.Contains(history.Disasters, d => d.Blow == Blow.Eruption && d.Year == lake.From));
        }
    }

    [Fact]
    public void Pilgrims_walk_to_where_their_faith_began_and_old_stones_are_carried_off()
    {
        foreach (History history in Histories)
        {
            Assert.All(history.Faiths, faith => Assert.All(faith.Pilgrims.Take(faith.Founded / History.Frame), many => Assert.Equal(0, many)));
            Assert.All(history.Monuments.Where(m => m.Robbed > 0), m => Assert.True(m.What is Work.Temple or Work.Fort && m.Robbed >= m.Year, $"{m}"));
            Assert.All(history.Lakes.Where(lake => lake.Homeless > 0), lake => Assert.True(lake.To > lake.From, $"{lake}"));
        }
        Faith[] famous = [.. Histories.SelectMany(h => h.Faiths).Where(f => f.Pilgrims.Max() > 5000)];
        Assert.NotEmpty(famous);
        Assert.True(famous.Count(f => Histories.Any(h => h.Faiths.Contains(f) && h.Monuments.Any(m => m.What == Work.Temple && m.Cell == f.Cell))) > 0.5 * famous.Length);
        Assert.Contains(Histories, h => h.Monuments.Any(m => m.Robbed > 0));
    }

    [Fact]
    public void Great_works_take_generations_and_few_grow_huge()
    {
        foreach (Monument work in Histories.SelectMany(h => h.Monuments))
        {
            int[] years = [work.Year, .. work.Raised];
            Assert.True(work.Raised.Count == 0 || work.What is Work.Temple or Work.Fort, $"{work}");
            Assert.All(years.Zip(years.Skip(1)), step => Assert.True(step.Second - step.First > 30, $"{work}"));
            Assert.True(work.Robbed == 0 || work.Robbed >= years[^1], $"{work}");
        }
        double Share(Work what, int times) => Histories.SelectMany(h => h.Monuments).Where(m => m.What == what).Average(m => m.Raised.Count >= times ? 1.0 : 0);
        Assert.InRange(Share(Work.Temple, 3), 0.001, 0.15);
        Assert.InRange(Share(Work.Fort, 3), 0.001, 0.15);
    }

    [Fact]
    public void Goods_travel_from_where_they_are_had_and_ports_lie_by_the_water()
    {
        for (int k = 0; k < Histories.Length; k++)
        {
            (GeneratedWorld world, History history) = (Worlds[k], Histories[k]);
            IEnumerable<int> Near(int cell) => world.Mesh.RegionsAround(world.RegionOfCell(cell)).Select(r => r - world.Mesh.BoundaryRegionCount);
            Assert.NotEmpty(history.Markets);
            Assert.All(history.Markets, m => Assert.InRange(m.To, m.From, History.Years));
            Assert.All(history.Markets.Where(m => m.Port), m => Assert.Contains(Near(m.Cell), c => c >= 0 && world.Water.Cover[world.RegionOfCell(c)] != Water.Land));
            Assert.All(history.Routes, r => Assert.Contains(r.B, Near(r.A)));
            // No metal is carried before anyone digs for it.
            foreach ((Good good, Metal metal) in new[] { (Good.Copper, Metal.Copper), (Good.Iron, Metal.Iron), (Good.Silver, Metal.Precious), (Good.Gems, Metal.Gems) })
            {
                int dug = history.Mines.Where(m => m.Metal == metal).Select(m => m.Opened).DefaultIfEmpty(History.Years).Min();
                Assert.All(history.Routes.Where(r => r.Good == good), r => Assert.True(r.From + History.Step > dug, $"{r}, dug in {dug}"));
            }
        }
    }

    [Fact]
    public void Coal_is_dug_late_and_no_more_than_lies_there()
    {
        for (int k = 0; k < Histories.Length; k++)
        {
            History history = Histories[k];
            var seams = Ore.In(Worlds[k]).Where(o => o.Metal == Metal.Coal).ToDictionary(o => o.Cell, o => o.Tonnes);
            Mine[] pits = [.. history.Mines.Where(m => m.Metal == Metal.Coal)];
            Assert.All(pits, m => Assert.True(history.Craft[Math.Min((m.Opened / History.Frame) + 1, history.Craft.Count - 1)][m.Cell] > 60, $"{m} before the age of iron"));
            Assert.All(pits.GroupBy(m => m.Cell), g => Assert.True(g.Sum(m => m.Tonnes) <= seams[g.Key] + g.Count(), $"cell {g.Key}: {g.Sum(m => m.Tonnes)} t of {seams[g.Key]}"));
        }
        Assert.Contains(Histories.SelectMany(h => h.Mines), m => m.Metal == Metal.Coal);
    }

    [Fact]
    public void Canals_lead_the_water_of_rivers_through_dry_land()
    {
        (int canals, int cells) = (0, 0);
        for (int k = 0; k < Histories.Length; k++)
        {
            foreach (Monument canal in Histories[k].Monuments.Where(m => m.What == Work.Canal))
            {
                int r = Worlds[k].RegionOfCell(canal.Cell);
                Assert.True(Worlds[k].Water.Flux[r] >= Hydrology.RiverFlux, $"{canal}: no river");
                Assert.True(Worlds[k].Climate.Rainfall[r] < 1.2 * Biomes.DryLimit(Worlds[k].Climate.Temperature[r]), $"{canal}: rain enough");
                canals++;
            }
            cells += Histories[k].Monuments.Where(m => m.What == Work.Canal).Select(m => m.Cell).Distinct().Count();
        }
        Assert.True(canals > 0 && cells == canals, $"{canals} canals on {cells} rivers"); // once its country is watered, none is dug there again
    }

    [Fact]
    public void Seats_move_for_a_reason_to_a_town_the_realm_holds()
    {
        foreach (History history in Histories)
        {
            Assert.Contains(history.Realms, r => r.Moves.Any(m => m.Reason != Reason.Conquest));
            for (int id = 0; id < history.Realms.Count; id++)
            {
                int seat = history.Realms[id].Seat;
                foreach (Move move in history.Realms[id].Moves)
                {
                    Assert.True(move.Reason is Reason.Distance or Reason.Trade or Reason.Safety or Reason.Conquest && move.Cell != seat, $"{move}");
                    Assert.Contains(history.Rules, r => r.Cell == move.Cell && r.To == id && r.Year <= move.Year + 10);
                    seat = move.Cell;
                }
            }
        }
    }

    [Fact]
    public void Silt_builds_deltas_out_and_closes_harbours_for_good()
    {
        for (int k = 0; k < Histories.Length; k++)
        {
            History history = Histories[k];
            for (int d = 0; d < Worlds[k].Deltas.Count; d++)
            {
                double[] reach = [.. history.Deltas.Select(now => now[d])];
                Assert.Equal(reach.Order(), reach);
                Assert.InRange(reach[0], 0.2, 0.4);
                Assert.Equal(1, reach[^1]);
            }
            Assert.All(history.Markets.Where(m => m.Silted > 0), m => Assert.True(m.Port && m.Silted >= m.From && m.Silted <= m.To + History.Step, m.ToString()));
        }
        Assert.Contains(Histories.SelectMany(h => h.Markets), m => m.Silted > 0);
    }

    [Fact]
    public void Soldiers_for_hire_come_with_money_and_leagues_join_free_towns()
    {
        foreach (History history in Histories)
        {
            int coins = history.Discoveries.Where(d => d.What == Invention.Coins).Select(d => d.Year).DefaultIfEmpty(History.Years).Min();
            Assert.All(history.Wars.Where(w => w.Hired > 0), w => Assert.True(w.To + History.Step > coins, $"{w}, coins in {coins}"));
            Assert.All(history.Disasters.Where(d => d.Blow == Blow.Company), d => Assert.True(d.Year > coins, $"{d}"));
            Assert.All(history.Realms.SelectMany(r => r.Rulers), r => Assert.InRange(r.Tax, 0, 15));
            Assert.All(history.Leagues, l => Assert.True(l.From <= l.To && l.Realms.Count > 1 && l.Realms.All(r => history.Realms[r].Order == Order.Republic), $"{l}"));
            // No one owns another before there are villages.
            Assert.All(history.Bound[0], share => Assert.Equal(0, share));
            Assert.InRange(history.Bound[^1].Max(), (byte)20, (byte)95);
        }
        Assert.Contains(Histories.SelectMany(h => h.Disasters), d => d.Blow == Blow.Company);
        Assert.Contains(Histories.SelectMany(h => h.Realms), r => r.Order == Order.Republic);
    }

    [Fact]
    public void Plagues_that_kill_many_are_centuries_apart_and_most_kill_few()
    {
        double Dead(History h, Disaster d) => d.Dead / h.People[d.Year / History.Frame].Sum(n => n / 0.8 * n / 0.8);
        (List<double> old, double worst) = ([], 0);
        foreach (History history in Histories)
        {
            Disaster[] plagues = [.. history.Disasters.Where(d => d.Blow == Blow.Plague)];
            int[] great = [.. plagues.Where(d => Dead(history, d) > 0.25).Select(d => d.Year)];
            Assert.All(great.Zip(great.Skip(1)), two => Assert.True(two.Second - two.First > 300, $"{two}"));
            // For two centuries a great one comes back, a dozen times in some worlds; all others stay near.
            old.AddRange(plagues.Where(d => !great.Any(year => d.Year >= year && d.Year < year + 210)).Select(d => Dead(history, d)));
            worst = Math.Max(worst, plagues.Select(d => Dead(history, d)).DefaultIfEmpty().Max());
        }
        Assert.InRange(old.Order().ElementAt(old.Count / 2), 0, 0.01);
        Assert.True(worst > 0.1, $"the worst killed {worst:P0}");
    }

    [Fact]
    public void What_happens_to_a_realm_happens_while_it_stands_and_in_order()
    {
        foreach (History history in Histories)
        {
            bool Stood(int realm, int year) => realm < 0 || (history.Realms[realm].Founded <= year && year <= history.Realms[realm].Ended);
            int End(Realm realm, int ruler) => ruler + 1 < realm.Rulers.Count ? realm.Rulers[ruler + 1].From : realm.Ended;
            int Found(Invention what) => history.Discoveries.Where(d => d.What == what).Select(d => d.Year).DefaultIfEmpty(History.Years).Min();
            Assert.All(history.Realms, (realm, number) =>
            {
                Assert.True(Stood(realm.Parent, realm.Founded) && Stood(realm.By, realm.Ended), $"{realm}");
                Assert.All(realm.Moves, move => Assert.True(Stood(number, move.Year), $"{move}"));
                Assert.All(realm.Rulers, (ruler, k) =>
                {
                    int end = End(realm, k);
                    Assert.True(Stood(ruler.By, end) && (ruler.Target < 0 || history.Realms[ruler.Target].Ended >= ruler.From), $"{ruler}");
                    Assert.Equal(ruler.Death == Death.Battle, ruler.By >= 0 && ruler.Death != Death.Murder);
                    Assert.All(ruler.Children, child => Assert.True(child.Born <= end && (child.To < 0 || (child.Wed <= end && Stood(child.To, child.Wed))), $"{child}"));
                });
            });
            Assert.All(history.Wars, war => Assert.All([war.Attacker, war.Defender], side => Assert.True(Stood(side, war.From) && Stood(side, war.To), $"{war}")));
            Assert.All(history.Wars, war => Assert.All(war.With.Concat(war.Against), ally => Assert.True(Stood(ally, war.From), $"{war}")));
            Assert.All(history.Bonds, bond => Assert.True(Stood(bond.Lord, bond.From) && Stood(bond.Lord, bond.To) && Stood(bond.Vassal, bond.To), $"{bond}"));
            Assert.All(history.Revolts, revolt => Assert.True(Stood(revolt.Realm, revolt.Year), $"{revolt}"));
            foreach ((int realm, int ruler, int year) in history.Monuments.Select(m => (m.Realm, m.Ruler, m.Year)).Concat(history.Decrees.Select(d => (d.Realm, d.Ruler, d.Year))))
            {
                Assert.InRange(year, history.Realms[realm].Rulers[ruler].From, End(history.Realms[realm], ruler));
            }
            Assert.All(history.Monuments.Where(m => m.What == Work.Fort), fort => Assert.All(fort.Raised, year => Assert.True(year >= Found(Invention.Castle), $"{fort}")));
        }
    }

    [Fact]
    public void Wars_end_when_no_one_fights_them_and_none_lasts_a_lifetime()
    {
        foreach (History history in Histories)
        {
            Assert.All(history.Wars, war => Assert.InRange(war.To - war.From, 0, 79)); // after 60 years everyone is tired of it, whoever swore it; it is over within the decade after
            // The few that outlast a generation were begun by those who had sworn it.
            Assert.InRange(history.Wars.Count(w => w.To - w.From > 30) / (double)history.Wars.Count, 0, 0.1);
            Assert.InRange(history.Wars.Count(w => w.Greatest is null) / (double)history.Wars.Count, 0, 0.06);
            bool Wed(int realm, int to, int year) => history.Realms[realm].Rulers.Any(r => r.Children.Any(child => child.To == to && child.Wed >= year && child.Wed < year + History.Step));
            Assert.InRange(history.Wars.Count(w => Wed(w.Attacker, w.Defender, w.To) || Wed(w.Defender, w.Attacker, w.To)) / (double)history.Wars.Count, 0.02, 0.2); // a marriage seals the peace
        }
    }

    [Fact]
    public void A_few_wars_are_over_a_town_that_takes_toll_and_those_who_win_them_get_it()
    {
        (int wars, int won, int taken) = (0, 0, 0);
        foreach (History history in Histories)
        {
            ILookup<int, Change> rules = history.Rules.ToLookup(r => r.Cell);
            int Owner(int cell, int year) => rules[cell].Where(r => r.Year <= year).Select(r => r.To).LastOrDefault(-1);
            Assert.All(history.Wars, war => Assert.Equal(war.Reason == Reason.Trade, war.Over is not null));
            foreach (War war in history.Wars.Where(w => w.Over is not null))
            {
                int town = war.Over!.Value.Town;
                // It may fall in the very decade the war begins.
                Assert.Contains(war.Defender, new[] { Owner(town, war.From - History.Step), Owner(town, war.From) });
                wars++;
                won += war.Won > 0 ? 1 : 0;
                taken += war.Won > 0 && Owner(town, war.To) == war.Attacker ? 1 : 0;
            }
        }
        Assert.InRange(wars / (double)Histories.Sum(h => h.Wars.Count), 0.01, 0.08);
        Assert.InRange(taken / (double)won, 0.4, 1);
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

    [Fact]
    public void Oaths_pass_from_parent_to_child_and_houses_remember_what_was_done_to_them()
    {
        int kept = 0, revenge = 0;
        foreach (History history in Histories)
        {
            Assert.All(history.Realms, (realm, number) => Assert.All(realm.Rulers, (ruler, k) =>
            {
                Assert.True(ruler.Target != number && ruler.Target < history.Realms.Count && (ruler.Done == 0 || ruler.Done >= ruler.From), $"{ruler}");
                Assert.True(ruler.By < 0 || ruler.Death is Death.Battle or Death.Murder, $"{ruler}");
                if (ruler.Sworn > 0)
                {
                    Ruler before = realm.Rulers[k - 1];
                    Assert.Equal((before.Aim, before.Target, before.Sworn + 1, 0), (ruler.Aim, ruler.Target, ruler.Sworn, before.Done));
                    kept += ruler.Done > 0 ? 1 : 0;
                }
            }));
            // No one goes to war for revenge who has nothing to avenge.
            War[] avenging = [.. history.Wars.Where(w => w.Reason == Reason.Revenge)];
            Assert.True(avenging.Count(w => w.Wrong != Wrong.None && w.Since <= w.From) > 0.95 * avenging.Length);
            Assert.All(history.Wars.Where(w => w.Broken), w => Assert.Equal(Wrong.None, w.Wrong));
            revenge += avenging.Length;
        }
        Assert.InRange(kept, 20, 2000);
        Assert.InRange(revenge, 50, 2000);
    }
}
