package models

import (
	"time"

	"github.com/ArmandoArV/DiviEat/back_golang/internal/utils"
)

// An order is the unit, not the table: a table is reused several times a
// night, while the order is what opens, accumulates and closes. It is also
// how Mexican POS software numbers it, and how the hackathon's happy path
// ends — "se marca como orden completada".

type DinerStatus string

const (
	DinerPending DinerStatus = "pendiente"
	DinerPaying  DinerStatus = "pagando"
	DinerPaid    DinerStatus = "pagado"
)

type Diner struct {
	ID     string      `bson:"id"     json:"id"`
	Name   string      `bson:"name"   json:"nombre"`
	Status DinerStatus `bson:"status" json:"estado"`
	Colour string      `bson:"colour" json:"color"`
}

type Item struct {
	ID       string `bson:"id"       json:"id"`
	Name     string `bson:"name"     json:"nombre"`
	Quantity int    `bson:"quantity" json:"cantidad"`
	// The whole line, not the unit price.
	Cents utils.Cents `bson:"cents" json:"importe"`
	// Who ordered it. Empty means nobody has claimed it yet.
	ClaimedBy []string `bson:"claimedBy" json:"de"`
	// A shared item splits between whoever ordered it, never the whole table.
	Shared bool `bson:"shared" json:"compartido"`
}

type Order struct {
	Number     string      `bson:"number"     json:"numero"`
	Table      int         `bson:"table"      json:"mesa"`
	Restaurant string      `bson:"restaurant" json:"restaurante"`
	Address    string      `bson:"address"    json:"direccion"`
	OpenedAt   string      `bson:"openedAt"   json:"abiertaDesde"`
	TotalCents utils.Cents `bson:"totalCents" json:"total"`
	Diners     []Diner     `bson:"diners"     json:"comensales"`
	Items      []Item      `bson:"items"      json:"productos"`
	UpdatedAt  time.Time   `bson:"updatedAt"  json:"actualizada"`
}

// Owed is what one diner's share comes to, shared items included.
//
// A shared line is divided between the people who ordered it, and the
// division is in whole cents: the remainder goes a cent at a time to the
// first of them, so the shares always add back up to the line. Dividing in
// pesos and rounding each share would quietly lose money off the table.
func (o Order) Owed(dinerID string) utils.Cents {
	var total utils.Cents
	for _, item := range o.Items {
		posicion := -1
		for i, id := range item.ClaimedBy {
			if id == dinerID {
				posicion = i
				break
			}
		}
		if posicion == -1 {
			continue
		}
		total += utils.Split(item.Cents, len(item.ClaimedBy))[posicion]
	}
	return total
}

// Unclaimed is what nobody has taken yet. The table cannot close while this
// is above zero — that is what keeps a mixed table, where the waiter enters
// some of the order, reconciling against the till.
func (o Order) Unclaimed() utils.Cents {
	var total utils.Cents
	for _, item := range o.Items {
		if len(item.ClaimedBy) == 0 {
			total += item.Cents
		}
	}
	return total
}

// Collected counts only what has actually been paid.
func (o Order) Collected() utils.Cents {
	var total utils.Cents
	for _, diner := range o.Diners {
		if diner.Status == DinerPaid {
			total += o.Owed(diner.ID)
		}
	}
	return total
}

// OrderView is what the front end receives: the order plus the figures it
// would otherwise have to recompute, so both sides cannot drift apart.
type OrderView struct {
	Order
	CollectedCents utils.Cents `json:"cobrado"`
	PendingCents   utils.Cents `json:"porCobrar"`
	UnclaimedCents utils.Cents `json:"sinAsignar"`
}

func (o Order) View() OrderView {
	cobrado := o.Collected()
	return OrderView{
		Order:          o,
		CollectedCents: cobrado,
		PendingCents:   o.TotalCents - cobrado,
		UnclaimedCents: o.Unclaimed(),
	}
}
