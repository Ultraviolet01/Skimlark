// PKGPATH: gno.land/r/skimlark/arcade_e2e

package arcade_e2e

import (
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/ufmt/v0"
	arcade "gno.land/r/skimlark/arcade"
)

const (
	refKey = "d04ab232742bb4ab3a1368bd4615e4e6d0224ab71a016baf8520a332c9778737"

	tA1         = "skimlark:v1:dev:g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh:run-alice-1:1200:4:rookie"
	sA1         = "b4816a9d6de641bab16c4b01d5ff2c5d8691909775b1e5da82e40071bea3c35ce7106052155fb9be6556a2415b5d456d8a92c75a750ef427ba799d9fd87fce01"
	tA2         = "skimlark:v1:dev:g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh:run-alice-2:900:1:ace"
	sA2         = "1598b6b8a7759e2ee6a17185b63d2ab4027b69e4b0c37879f5e7b9967796805fd013e83bbe614c3d866809a216224d835a19755f93b604a208790bf2e2b5c403"
	tB1         = "skimlark:v1:dev:g1vfhkyh6lta047h6lta047h6lta047h6l03vdhu:run-bob-0001:3000:10:blaster"
	sB1         = "8fc190a2e47681055c10ba7e30b21135bb687294e325f84b3d59a517a8a5bb321b47a0b46d61b45f47aa8402d35eca0dba8d7d3b6744a185b9a7d9b6198cda05"
	tOtherChain = "skimlark:v1:test11:g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh:run-alice-x:500:0:ace"
	sOtherChain = "8dc1dbde29f0bc0e3cb893604b7ed510691e7d8cc1880ae63b1cc4f4175574cab4cd0f73cd7acd7dbfe66b0cbad8e13b43ab1b95b7dccf77d843849d33a73b06"
	tTooNear    = "skimlark:v1:dev:g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh:run-alice-3:10:50:ace"
	sTooNear    = "04af9a5088b680ee7a96d18ca54e53afec5cf603721f5f869f9da7518164a31d97eaaeaa53ad16d484a996ed62e7d78fcf1a92ebc91f10fffc115ee012a7530f"
	tForged     = "skimlark:v1:dev:g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh:run-forged1:99999:0:ace"
	sForged     = "e58df6b7ad23fa8927d44411494254ac2176cc6907e02c333e55b2e5011ec574a558a5b34b8e5980f61d8f3616e31860a7f989b259c89ea8fd9d89dad4293f0e"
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

	// before the referee key is set, nothing can be submitted
	testing.SetRealm(testing.NewUserRealm(alice))
	panics("referee key not set", func() { arcade.SubmitRun(cross(cur), tA1, sA1) })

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

	// the page
	page := arcade.Render("")
	ok(strings.Contains(page, "| 1 | [Comet](./arcade:pilot/"+bob.String()+") | 3500 | 3000 m | 1 | Silver |"), page)
	ok(strings.Contains(page, "| 2 | [Comet_2]"), page)
	ok(strings.Contains(page, "**2** pilots · **3** runs · **5100** metres"), page)
	card := arcade.Render("pilot/" + alice.String())
	ok(strings.Contains(card, "# Comet_2"), card)
	ok(strings.Contains(card, "| Rank | #2 |"), card)
	ok(strings.Contains(card, "**Bronze** badge"), card)
	ok(strings.Contains(arcade.Render("pilot/"+boss.String()), "Unknown pilot"))

	println("failures:", failures)
}

// Output:
// failures: 0
