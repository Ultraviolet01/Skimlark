// PKGPATH: gno.land/r/skimlark/arcade_e2e

package arcade_e2e

import (
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/ufmt/v0"
	arcade "gno.land/r/g1yxs2c8n6hduxna60qll6774clduk3pvfwn660s/arcade"
)

const (
	refKey = "d04ab232742bb4ab3a1368bd4615e4e6d0224ab71a016baf8520a332c9778737"

	tA1         = "skimlark:v2:dev:g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh:run-alice-1:1200:4:rookie:0:1:20794:1:20794:e-fly-800.flyer,e-near-2.swoosh"
	sA1         = "25f18db588fdfe1020f8d5d9cf1742c9eea4222afc95823240aae3c34c92c9a62f4273ca1a5a2faadd56dc2cd20bef7eab7c2adf014f1b0dd38b84dad96ad002"
	tA2         = "skimlark:v2:dev:g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh:run-alice-2:900:1:ace:1:1:20795:2:20794,20795:e-fly-800.flyer,e-near-2.swoosh,e-fly-900.flyer"
	sA2         = "9fde0a84301963fdb920cbbed9ad4c5139b0405da1061b259663ad652f26cf5cb539e59c05e058362a291f2c64ed5a79c0a62ff0fae99ee169b381ee8c3e7109"
	tB1         = "skimlark:v2:dev:g1vfhkyh6lta047h6lta047h6lta047h6l03vdhu:run-bob-0001:3000:10:blaster:0:1:20794:0:20794:-"
	sB1         = "96904d40654e3d04f634bcb05bf9f70d92a68aa9c72ef5d508c6acc4cd34fd648399e70453dbfae9546c4d32d0d1d9ed48ea2df9e12bb0c02fdfa9b6a3c9d90d"
	tOtherChain = "skimlark:v2:test11:g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh:run-alice-x:500:0:ace:0:1:20794:0:-:-"
	sOtherChain = "8fc153d9b58e21ffd66574196ead857cd2be26bde95294e368ddcfbb6deb1d08d40676936c9c32abc8711e2cce13b4223fddbbfff28e09c7711b469775821003"
	tTooNear    = "skimlark:v2:dev:g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh:run-alice-3:10:50:ace:0:1:20794:0:-:-"
	sTooNear    = "dd55f920ecaf1c5e368984ebd0cb70828c461b23e0bcf4846aee5365251ae7ad5b90668b91429776293c58ce13b9ced12e1354490e73723844e677cc32fb8301"
	tForged     = "skimlark:v2:dev:g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh:run-forged1:99999:0:ace:0:1:20794:0:-:-"
	sForged     = "128fd117852ca06b11fb7981bce2d4bd0d2893bd3204f9fac0ebb40696e9d5e74cd05ee66533642c337f9352f4b0d7f129b3ca56326d2b4a308560c7efae4a00"
)

var (
	alice    = testutils.TestAddress("alice")
	bob      = testutils.TestAddress("bob")
	boss     = arcade.Admin()
	failures = 0
)

func check(cond bool, msg string) {
	if !cond {
		failures++
		println("FAIL:", msg)
	}
}

func eq(want, got int) { check(want == got, ufmt.Sprintf("want %d, got %d", want, got)) }

func ok(cond bool, msg ...string) { check(cond, strings.Join(msg, " ")) }

// panics checks that fn aborts (a panic inside the realm) with a message containing want.
func panics(want string, fn func()) {
	r := revive(fn)
	msg := ufmt.Sprintf("%v", r)
	check(r != nil && strings.Contains(msg, want), "expected abort "+want+", got "+msg)
}

func main(cur realm) {

	// the realm starts with the deployed server's key, so this test's tickets are refused until the admin rotates it
	ok(arcade.Referee() == arcade.InitialReferee, "starts with InitialReferee")
	testing.SetRealm(testing.NewUserRealm(alice))
	panics("signature does not match the referee key", func() { arcade.SubmitRun(cross(cur), tA1, sA1) })

	// only the admin sets the key
	panics("only the admin", func() { arcade.SetReferee(cross(cur), refKey) })
	testing.SetRealm(testing.NewUserRealm(boss))
	panics("32 bytes", func() { arcade.SetReferee(cross(cur), "abcd") })
	arcade.SetReferee(cross(cur), refKey)
	ok(refKey == arcade.Referee(), "referee key")

	// a good run scores 1 per metre + 50 per near miss
	testing.SetRealm(testing.NewUserRealm(alice))
	eq(1400, arcade.SubmitRun(cross(cur), tA1, sA1))
	eq(1400, arcade.BestOf(alice))
	eq(1, arcade.RankOf(alice))
	eq(1, arcade.StreakOf(alice))

	// replays, stolen tickets, forged signatures, other chains and impossible runs are refused
	panics("already submitted", func() { arcade.SubmitRun(cross(cur), tA1, sA1) })
	panics("signature does not match", func() { arcade.SubmitRun(cross(cur), tForged, sForged) })
	panics("signature does not match", func() { arcade.SubmitRun(cross(cur), strings.Replace(tA2, ":900:", ":9000:", 1), sA2) })
	panics("another chain", func() { arcade.SubmitRun(cross(cur), tOtherChain, sOtherChain) })
	panics("too many near misses", func() { arcade.SubmitRun(cross(cur), tTooNear, sTooNear) })
	panics("bad signature", func() { arcade.SubmitRun(cross(cur), tA2, "zz") })
	testing.SetRealm(testing.NewUserRealm(bob))
	panics("another player", func() { arcade.SubmitRun(cross(cur), tA2, sA2) })

	// a worse run counts but keeps the best
	testing.SetRealm(testing.NewUserRealm(alice))
	eq(950, arcade.SubmitRun(cross(cur), tA2, sA2))
	eq(1400, arcade.BestOf(alice))
	eq(2, arcade.RunsOf(alice))
	eq(2100, arcade.MetersOf(alice))

	// bob takes the top spot
	testing.SetRealm(testing.NewUserRealm(bob))
	eq(3500, arcade.SubmitRun(cross(cur), tB1, sB1))
	eq(1, arcade.RankOf(bob))
	eq(2, arcade.RankOf(alice))
	eq(0, arcade.RankOf(boss))

	// names: valid, unique, renamable
	testing.SetRealm(testing.NewUserRealm(alice))
	panics("name must be", func() { arcade.SetName(cross(cur), "1x") })
	arcade.SetName(cross(cur), "Comet")
	testing.SetRealm(testing.NewUserRealm(bob))
	panics("taken", func() { arcade.SetName(cross(cur), "comet") })
	arcade.SetName(cross(cur), "Nova")
	testing.SetRealm(testing.NewUserRealm(alice))
	arcade.SetName(cross(cur), "Comet_2")
	testing.SetRealm(testing.NewUserRealm(bob))
	arcade.SetName(cross(cur), "Comet") // free again

	// pause
	testing.SetRealm(testing.NewUserRealm(alice))
	panics("only the admin", func() { arcade.SetPaused(cross(cur), true) })
	testing.SetRealm(testing.NewUserRealm(boss))
	arcade.SetPaused(cross(cur), true)
	testing.SetRealm(testing.NewUserRealm(alice))
	panics("paused", func() { arcade.SubmitRun(cross(cur), tA2, sA2) })
	testing.SetRealm(testing.NewUserRealm(boss))
	arcade.SetPaused(cross(cur), false)

	// season quests and badges: quests counted once even when a later ticket repeats them
	eq(3, arcade.QuestsDoneOf(alice))
	eq(0, arcade.QuestsDoneOf(bob))
	ok(strings.Contains(arcade.BadgesOf(alice), "flyer:0:2"), "two flyer quests: "+arcade.BadgesOf(alice))
	ok(strings.Contains(arcade.BadgesOf(alice), "swoosh:0:1"), arcade.BadgesOf(alice))
	ok(!strings.Contains(arcade.BadgesOf(alice), "explorer:"), "explorer starts at the Asteroid Belt: "+arcade.BadgesOf(alice))
	ok(strings.Contains(arcade.BadgesOf(alice), "m202612:0:2"), "two December days: "+arcade.BadgesOf(alice))
	ok(strings.Contains(arcade.BadgesOf(alice), "chain:0:2"), arcade.BadgesOf(alice))
	ok(strings.Contains(arcade.BadgesOf(bob), "topgun:3:1"), "bob reached #1: "+arcade.BadgesOf(bob))
	ok(strings.Contains(arcade.BadgesOf(alice), "topgun:3:1"), "alice was #1 before bob: "+arcade.BadgesOf(alice))
	top := strings.Split(strings.TrimSpace(arcade.Top(10)), "\n")
	ok(len(top) == 2 && strings.HasPrefix(top[0], "1|"+bob.String()+"|") && strings.HasPrefix(top[1], "2|"+alice.String()+"|"), "Top lists bob then alice: "+arcade.Top(10))
	ok(len(strings.Split(strings.TrimSpace(arcade.Top(1)), "\n")) == 1, "Top(1) has one line")

	// the page
	page := arcade.Render("")
	ok(strings.Contains(page, "| 1 | [Comet](./arcade:pilot/"+bob.String()+") | 3500 | 3000 m | 1 | Silver |"), page)
	ok(strings.Contains(page, "| 2 | [Comet_2]"), page)
	ok(strings.Contains(page, "**2** pilots · **3** runs · **5100** metres"), page)
	card := arcade.Render("pilot/" + alice.String())
	ok(strings.Contains(card, "# Comet_2"), card)
	ok(strings.Contains(card, "| Rank | #2 |"), card)
	ok(strings.Contains(card, "**Bronze** badge"), card)
	ok(strings.Contains(card, "| Season quests | 3 |"), card)
	ok(strings.Contains(card, "| Long Hauler | Bronze | 2 |"), card)
	ok(strings.Contains(card, "| December 2026 | Bronze | 2 |"), card)
	ok(strings.Contains(arcade.Render("pilot/"+boss.String()), "Unknown pilot"))

	println("failures:", failures)
}

// Output:
// failures: 0
