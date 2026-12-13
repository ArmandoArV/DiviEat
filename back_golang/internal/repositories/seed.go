package repositories

import (
	"context"
	"errors"
	"fmt"

	"github.com/ArmandoArV/DiviEat/back_golang/internal/models"
	"github.com/ArmandoArV/DiviEat/back_golang/internal/types"
)

// Several tables, not one.
//
// With a single demo order everyone testing at the same time lands in the
// same table and steps on each other: one person claims the flautas and they
// vanish from someone else's screen, which reads as a bug. And after the
// first run nothing is left unclaimed, so the next person has nothing to tap.
// One table per tester fixes both.
const (
	PrimeraMesa = 2471
	MesasDemo   = 6
)

// NumerosDemo lists the seeded orders, in the order they should be printed.
func NumerosDemo() []string {
	numeros := make([]string, 0, MesasDemo)
	for i := 0; i < MesasDemo; i++ {
		numeros = append(numeros, fmt.Sprint(PrimeraMesa+i))
	}
	return numeros
}

// MesaDemo builds one table.
//
// The figures are the canonical ones the Figma screens were drawn against:
// the lines add up to the total, and so do the diners' shares. Two lines are
// deliberately left unclaimed, because the first thing someone should be able
// to do is tap something and watch their share appear.
func MesaDemo(numero string, mesa int) models.Order {
	return models.Order{
		Number:     numero,
		Table:      mesa,
		Restaurant: "La Nortestense",
		Address:    "Av. Revolución 120",
		OpenedAt:   "20:15",
		TotalCents: 124000,
		Diners: []models.Diner{
			{ID: "ana", Name: "Ana", Status: models.DinerPaid, Colour: "var(--color-rose-base)"},
			{ID: "luis", Name: "Luis", Status: models.DinerPaying, Colour: "var(--color-teal-base)"},
			{ID: "sofia", Name: "Sofía", Status: models.DinerPending, Colour: "var(--color-amber-base)"},
		},
		Items: []models.Item{
			{ID: "tacos", Name: "Tacos de pastor", Quantity: 4, Cents: 24000, ClaimedBy: []string{"ana"}},
			{ID: "cerveza", Name: "Cerveza clara", Quantity: 2, Cents: 15000, ClaimedBy: []string{"ana"}},
			{ID: "guacamole", Name: "Guacamole", Quantity: 1, Cents: 12000, Shared: true, ClaimedBy: []string{"luis", "sofia"}},
			{ID: "michelada", Name: "Michelada", Quantity: 1, Cents: 9500, ClaimedBy: []string{"luis"}},
			{ID: "quesadillas", Name: "Quesadillas", Quantity: 3, Cents: 19500, ClaimedBy: []string{"sofia"}},
			{ID: "flan", Name: "Flan napolitano", Quantity: 2, Cents: 24000, ClaimedBy: []string{"sofia"}},
			{ID: "flautas", Name: "Flautas de pollo", Quantity: 1, Cents: 14500, ClaimedBy: []string{}},
			{ID: "horchata", Name: "Agua de horchata", Quantity: 1, Cents: 5500, ClaimedBy: []string{}},
		},
	}
}

// Seed writes any table that is missing. It never overwrites: a restart
// mid-demo must not undo what people just claimed.
func Seed(ctx context.Context, orders OrderStore) (int, error) {
	sembradas := 0
	for i, numero := range NumerosDemo() {
		if _, err := orders.Get(ctx, numero); err == nil {
			continue
		} else if !errors.Is(err, types.ErrOrderNotFound) {
			return sembradas, err
		}
		if err := orders.Save(ctx, MesaDemo(numero, 7+i)); err != nil {
			return sembradas, err
		}
		sembradas++
	}
	return sembradas, nil
}

// Reset puts one table back how it started.
//
// Without it a table is single-use: after one run everything is claimed and
// the next person has nothing to do. Redeploying to clear it is not an option
// in front of people.
func Reset(ctx context.Context, orders OrderStore, numero string) error {
	for i, candidato := range NumerosDemo() {
		if candidato == numero {
			return orders.Save(ctx, MesaDemo(numero, 7+i))
		}
	}
	return types.ErrOrderNotFound
}
