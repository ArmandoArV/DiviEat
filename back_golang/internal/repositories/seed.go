package repositories

import (
	"context"
	"errors"

	"github.com/ArmandoArV/DiviEat/back_golang/internal/models"
	"github.com/ArmandoArV/DiviEat/back_golang/internal/types"
)

// MesaDemo is the canonical demo order. The figures are squared against the
// Figma screens: the lines add up to the total, and so do the diners' shares.
// Change one and the screens start lying.
func MesaDemo() models.Order {
	return models.Order{
		Number:     "2471",
		Table:      7,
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
			// Left unclaimed on purpose: whoever scans the QR has something
			// to take, which is the whole point of the screen.
			{ID: "flautas", Name: "Flautas de pollo", Quantity: 1, Cents: 14500},
			{ID: "horchata", Name: "Agua de horchata", Quantity: 1, Cents: 5500},
		},
	}
}

// Seed writes the demo order if it is not there. It never overwrites: a
// restart mid-demo must not undo what people just claimed.
func Seed(ctx context.Context, orders OrderStore) (bool, error) {
	demo := MesaDemo()
	_, err := orders.Get(ctx, demo.Number)
	if err == nil {
		return false, nil
	}
	if !errors.Is(err, types.ErrOrderNotFound) {
		return false, err
	}
	return true, orders.Save(ctx, demo)
}
