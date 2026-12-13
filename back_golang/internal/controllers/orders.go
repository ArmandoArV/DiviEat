package controllers

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"strings"

	"github.com/ArmandoArV/DiviEat/back_golang/internal/models"
	"github.com/ArmandoArV/DiviEat/back_golang/internal/repositories"
	"github.com/ArmandoArV/DiviEat/back_golang/internal/types"
	"github.com/ArmandoArV/DiviEat/back_golang/internal/utils"
)

// Colours a diner can be given on arrival. They identify a person at the
// table; how a diner is doing is shown by their status, not their colour.
var colores = []string{
	"var(--color-rose-base)",
	"var(--color-teal-base)",
	"var(--color-amber-base)",
	"var(--color-sunset-base)",
	"var(--color-primary-base)",
}

type OrdersController struct {
	orders repositories.OrderStore
}

func NewOrdersController(orders repositories.OrderStore) *OrdersController {
	return &OrdersController{orders: orders}
}

func (c *OrdersController) Get(ctx context.Context, number string) (*models.OrderView, error) {
	order, err := c.orders.Get(ctx, normalizar(number))
	if err != nil {
		return nil, err
	}
	vista := order.View()
	return &vista, nil
}

// Join registers someone at the table. The only thing asked for is a name,
// so the others can tell who is who.
func (c *OrdersController) Join(ctx context.Context, number, name string) (*models.OrderView, string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil, "", types.ErrNameRequired
	}

	order, err := c.orders.Get(ctx, normalizar(number))
	if err != nil {
		return nil, "", err
	}

	diner := models.Diner{
		ID:     idAleatorio(),
		Name:   name,
		Status: models.DinerPending,
		Colour: colores[len(order.Diners)%len(colores)],
	}
	actualizada, err := c.orders.AddDiner(ctx, order.Number, diner)
	if err != nil {
		return nil, "", err
	}
	vista := actualizada.View()
	return &vista, diner.ID, nil
}

// Claim takes or releases a line. Taking something already taken by someone
// else is not a conflict: that is a shared dish, and it divides between them.
func (c *OrdersController) Claim(ctx context.Context, number, itemID, dinerID string, claim bool) (*models.OrderView, error) {
	order, err := c.orders.Claim(ctx, normalizar(number), itemID, dinerID, claim)
	if err != nil {
		return nil, err
	}
	vista := order.View()
	return &vista, nil
}

// Reset puts a demo table back how it started. It is deliberately a normal
// endpoint and not a hidden one: whoever is testing has to be able to clear
// the table themselves, from the phone, without anyone redeploying.
func (c *OrdersController) Reset(ctx context.Context, number string) (*models.OrderView, error) {
	if err := repositories.Reset(ctx, c.orders, normalizar(number)); err != nil {
		return nil, err
	}
	return c.Get(ctx, number)
}

// Demos lists the seeded tables, for the sheet of QR codes.
func (c *OrdersController) Demos() []string {
	return repositories.NumerosDemo()
}

func (c *OrdersController) SetStatus(ctx context.Context, number, dinerID string, status models.DinerStatus) (*models.OrderView, error) {
	order, err := c.orders.SetDinerStatus(ctx, normalizar(number), dinerID, status)
	if err != nil {
		return nil, err
	}
	vista := order.View()
	return &vista, nil
}

// Owed is what a diner has to pay, tip included. The server works it out
// rather than trusting a number the phone sends: an amount that arrives from
// the client is an amount anyone can change.
func (c *OrdersController) Owed(ctx context.Context, number, dinerID string, tipPercent int) (utils.Cents, error) {
	order, err := c.orders.Get(ctx, normalizar(number))
	if err != nil {
		return 0, err
	}
	consumo := order.Owed(dinerID)
	propina := utils.Cents(int64(consumo) * int64(tipPercent) / 100)
	return consumo + propina, nil
}

func normalizar(numero string) string {
	return strings.ToUpper(strings.TrimSpace(numero))
}

func idAleatorio() string {
	buf := make([]byte, 8)
	_, _ = rand.Read(buf)
	return hex.EncodeToString(buf)
}
