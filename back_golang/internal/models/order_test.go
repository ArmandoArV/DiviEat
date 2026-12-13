package models

import "testing"

// The canonical demo table, with the figures the Figma screens were drawn
// against. If these stop adding up, the screens are lying.
func mesa7() Order {
	return Order{
		Number: "2471", Table: 7, TotalCents: 124000,
		Diners: []Diner{
			{ID: "ana", Name: "Ana", Status: DinerPaid},
			{ID: "luis", Name: "Luis", Status: DinerPaying},
			{ID: "mariana", Name: "Mariana", Status: DinerPending},
			{ID: "sofia", Name: "Sofía", Status: DinerPending},
		},
		Items: []Item{
			{ID: "tacos", Name: "Tacos de pastor", Quantity: 4, Cents: 24000, ClaimedBy: []string{"ana"}},
			{ID: "cerveza", Name: "Cerveza clara", Quantity: 2, Cents: 15000, ClaimedBy: []string{"ana"}},
			{ID: "guacamole", Name: "Guacamole", Quantity: 1, Cents: 12000, Shared: true,
				ClaimedBy: []string{"luis", "mariana", "sofia"}},
			{ID: "flautas", Name: "Flautas de pollo", Quantity: 1, Cents: 14500, ClaimedBy: []string{"mariana"}},
			{ID: "horchata", Name: "Agua de horchata", Quantity: 1, Cents: 5500, ClaimedBy: []string{"mariana"}},
			{ID: "michelada", Name: "Michelada", Quantity: 1, Cents: 9500, ClaimedBy: []string{"luis"}},
			{ID: "quesadillas", Name: "Quesadillas", Quantity: 3, Cents: 19500, ClaimedBy: []string{"sofia"}},
			{ID: "flan", Name: "Flan napolitano", Quantity: 2, Cents: 24000, ClaimedBy: []string{"sofia"}},
		},
	}
}

func TestEachShareMatchesTheDesign(t *testing.T) {
	orden := mesa7()
	esperado := map[string]int64{
		"ana": 39000, "luis": 13500, "mariana": 24000, "sofia": 47500,
	}
	for id, quiero := range esperado {
		if dio := orden.Owed(id); int64(dio) != int64(quiero) {
			t.Errorf("Owed(%q) = %d, esperaba %d", id, dio, quiero)
		}
	}
}

func TestTheSharesAddUpToTheTotal(t *testing.T) {
	// If they do not, somebody eats for free or pays twice.
	orden := mesa7()
	var suma int64
	for _, d := range orden.Diners {
		suma += int64(orden.Owed(d.ID))
	}
	if suma != int64(orden.TotalCents) {
		t.Errorf("las partes suman %d y el total es %d", suma, orden.TotalCents)
	}
}

func TestCollectedCountsOnlyWhatIsPaid(t *testing.T) {
	orden := mesa7()
	// Only Ana has paid; Luis is mid-payment and does not count yet.
	if dio := orden.Collected(); int64(dio) != 39000 {
		t.Errorf("Collected() = %d, esperaba 39000", dio)
	}
	v := orden.View()
	if int64(v.PendingCents) != 85000 {
		t.Errorf("porCobrar = %d, esperaba 85000", v.PendingCents)
	}
}

func TestUnclaimedBlocksClosingTheTable(t *testing.T) {
	orden := mesa7()
	if dio := orden.Unclaimed(); dio != 0 {
		t.Errorf("todo esta reclamado, Unclaimed() = %d", dio)
	}

	// What a waiter-entered jug looks like before anyone takes it.
	orden.Items = append(orden.Items, Item{ID: "jarra", Name: "Jarra de agua", Cents: 8000})
	if dio := orden.Unclaimed(); int64(dio) != 8000 {
		t.Errorf("Unclaimed() = %d, esperaba 8000", dio)
	}
}
