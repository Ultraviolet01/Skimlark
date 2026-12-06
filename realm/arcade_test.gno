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
	uassert.Equal(t, "", Badge(999))
	uassert.Equal(t, "Bronze", Badge(1000))
	uassert.Equal(t, "Platinum", Badge(50000))
	uassert.True(t, boardKey(5000, alice) < boardKey(10, alice))
}

func TestParseTicket(cur realm, t *testing.T) {
	d := parseTicket("skimlark:v1:dev:g1abc:run-0001:120:3:ace")
	uassert.Equal(t, 120, d.meters)
	uassert.Equal(t, 3, d.nearMisses)
	uassert.Equal(t, "ace", d.pilot)
	for _, bad := range []string{
		"skimlark:v2:dev:g1abc:run-0001:120:3:ace",
		"skimlark:v1:dev:g1abc:short:120:3:ace",
		"skimlark:v1:dev:g1abc:run-0001:-1:3:ace",
		"skimlark:v1:dev:g1abc:run-0001:012:3:ace",
		"skimlark:v1:dev:g1abc:run-0001:120:3",
		"skimlark:v1:dev:g1abc:run-0001:120:3:a b",
	} {
		uassert.PanicsContains(t, cur, "", func() { parseTicket(bad) }, bad)
	}
}

func TestNames(t *testing.T) {
	uassert.True(t, validName("Comet_2"))
	uassert.False(t, validName("2Comet"))
	uassert.False(t, validName("ab"))
	uassert.False(t, validName("co-met"))
	uassert.False(t, validName("abcdefghijklmnopq"))
}
