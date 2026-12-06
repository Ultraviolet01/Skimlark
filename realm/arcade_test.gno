package arcade

import (
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

func TestStreak(t *testing.T) {
	p := &Pilot{}
	updateStreak(p, 100)
	updateStreak(p, 100)
	updateStreak(p, 101)
	updateStreak(p, 102)
	uassert.Equal(t, 3, p.Streak)
	updateStreak(p, 105)
	uassert.Equal(t, 1, p.Streak)
	uassert.Equal(t, 3, p.BestStreak)
}

func TestBadgeAndKey(t *testing.T) {
	alice := testutils.TestAddress("alice")
	uassert.Equal(t, "", ScoreBadge(999))
	uassert.Equal(t, "Bronze", ScoreBadge(1000))
	uassert.Equal(t, "Platinum", ScoreBadge(50000))
	uassert.True(t, boardKey(5000, alice) < boardKey(10, alice))
}

func TestParseTicket(cur realm, t *testing.T) {
	d := parseTicket("skimlark:v2:dev:g1abc:run-0001:120:3:ace:1:2:20800:4:20798,20800:e-fly-800.flyer,w-near-60.swoosh")
	uassert.Equal(t, 120, d.meters)
	uassert.Equal(t, 3, d.nearMisses)
	uassert.Equal(t, "ace", d.pilot)
	uassert.Equal(t, 1, d.livesUsed)
	uassert.Equal(t, 2, d.zone)
	uassert.Equal(t, 20800, d.day)
	uassert.Equal(t, 4, d.questStreak)
	uassert.Equal(t, 2, len(d.days))
	uassert.Equal(t, 2, len(d.quests))
	uassert.Equal(t, "w-near-60", d.quests[1].id)
	uassert.Equal(t, "swoosh", d.quests[1].family)
	empty := parseTicket("skimlark:v2:dev:g1abc:run-0001:120:3:ace:0:1:20800:0:-:-")
	uassert.Equal(t, 0, len(empty.days)+len(empty.quests))
	for _, bad := range []string{
		"skimlark:v1:dev:g1abc:run-0001:120:3:ace",
		"skimlark:v2:dev:g1abc:short:120:3:ace:0:1:20800:0:-:-",
		"skimlark:v2:dev:g1abc:run-0001:-1:3:ace:0:1:20800:0:-:-",
		"skimlark:v2:dev:g1abc:run-0001:012:3:ace:0:1:20800:0:-:-",
		"skimlark:v2:dev:g1abc:run-0001:120:3:a b:0:1:20800:0:-:-",
		"skimlark:v2:dev:g1abc:run-0001:120:3:ace:0:0:20800:0:-:-",     // zone starts at 1
		"skimlark:v2:dev:g1abc:run-0001:120:3:ace:0:1:20800:0:20801:-", // a day after the run
		"skimlark:v2:dev:g1abc:run-0001:120:3:ace:0:1:20800:0:20790:-", // more than a week ago
		"skimlark:v2:dev:g1abc:run-0001:120:3:ace:0:1:20800:0:-:nofamily",
		"skimlark:v2:dev:g1abc:run-0001:120:3:ace:0:1:20800:0:-:a b.flyer",
	} {
		uassert.PanicsContains(t, cur, "", func() { parseTicket(bad) }, bad)
	}
}

func TestBadgeTiers(t *testing.T) {
	uassert.Equal(t, -1, TierFor("graze", 9))
	uassert.Equal(t, 0, TierFor("graze", 10))
	uassert.Equal(t, 3, TierFor("graze", 999))
	uassert.Equal(t, -1, TierFor("topgun", 0)) // never ranked
	uassert.Equal(t, -1, TierFor("topgun", 51))
	uassert.Equal(t, 0, TierFor("topgun", 50))
	uassert.Equal(t, 2, TierFor("topgun", 7))
	uassert.Equal(t, 3, TierFor("topgun", 1))
	uassert.Equal(t, -1, TierFor("nope", 5))
	uassert.Equal(t, "m202612", monthBadge(SeasonStartDay))
	uassert.Equal(t, "", monthBadge(SeasonStartDay-1))
	uassert.Equal(t, "m202706", monthBadge(SeasonStartDay+SeasonDays-1))
	uassert.Equal(t, "", monthBadge(SeasonStartDay+SeasonDays))
}

func TestSeasonRecords(t *testing.T) {
	p := &Pilot{}
	dec, jan := SeasonStartDay, SeasonStartDay+25 // 7 Dec 2026, 1 Jan 2027
	p.recordDays([]int{dec, dec, dec + 1})
	p.recordDays([]int{dec + 1, jan})
	uassert.Equal(t, 2, p.value("m202612"))
	uassert.Equal(t, 1, p.value("m202701"))
	uassert.Equal(t, 2, p.value("season"))
	q := []questDone{{"e-fly-800", "flyer"}, {"e-fly-800", "flyer"}, {"m-near-6", "swoosh"}, {"x-1", "nofamily"}, {"y-2", "graze"}}
	uassert.Equal(t, 2, p.recordQuests(q))
	uassert.Equal(t, 0, p.recordQuests(q)) // sending the same week again changes nothing
	uassert.Equal(t, 1, p.value("flyer"))
	uassert.Equal(t, 0, p.value("graze")) // only quest families count quests
	p.recordFeats(3000, 30, 0, 2)
	p.recordFeats(9000, 12, 1, 6)
	uassert.Equal(t, 30, p.value("graze"))
	uassert.Equal(t, 3000, p.value("ghost")) // the run that used a life doesn't count
	uassert.Equal(t, 10, p.value("hairs"))   // 30 per 3,000 m
	uassert.Equal(t, 5, p.value("explorer"))
	uassert.Equal(t, 6, p.value("looper"))
	p.Runs, p.BestRank = 12, 9
	got := BadgesFor(p)
	ids := ""
	for _, b := range got {
		ids += b.ID + ":" + TierNames[b.Tier] + " "
	}
	uassert.Equal(t, "flyer:Bronze swoosh:Bronze graze:Silver ghost:Bronze hairs:Bronze explorer:Platinum looper:Bronze season:Bronze chain:Silver topgun:Gold m202612:Bronze m202701:Bronze ", ids)
}

func TestNames(t *testing.T) {
	uassert.True(t, validName("Comet_2"))
	uassert.False(t, validName("2Comet"))
	uassert.False(t, validName("ab"))
	uassert.False(t, validName("co-met"))
	uassert.False(t, validName("abcdefghijklmnopq"))
}
