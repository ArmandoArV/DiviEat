package repositories

import (
	"context"
	"errors"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"github.com/ArmandoArV/DiviEat/back_golang/internal/models"
	"github.com/ArmandoArV/DiviEat/back_golang/internal/types"
)

const OrdersCollection = "orders"

// OrderStore is what the controller depends on, so tests can stand in for
// Mongo without a server.
type OrderStore interface {
	Get(ctx context.Context, number string) (*models.Order, error)
	Save(ctx context.Context, order models.Order) error
	Claim(ctx context.Context, number, itemID, dinerID string, claim bool) (*models.Order, error)
	AddDiner(ctx context.Context, number string, diner models.Diner) (*models.Order, error)
	SetDinerStatus(ctx context.Context, number, dinerID string, status models.DinerStatus) (*models.Order, error)
}

type OrderRepository struct {
	orders *mongo.Collection
}

func NewOrderRepository(db *mongo.Database) *OrderRepository {
	return &OrderRepository{orders: db.Collection(OrdersCollection)}
}

func (r *OrderRepository) EnsureIndexes(ctx context.Context) error {
	_, err := r.orders.Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys:    bson.D{{Key: "number", Value: 1}},
		Options: options.Index().SetUnique(true),
	})
	return err
}

func (r *OrderRepository) Get(ctx context.Context, number string) (*models.Order, error) {
	var order models.Order
	err := r.orders.FindOne(ctx, bson.M{"number": number}).Decode(&order)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, types.ErrOrderNotFound
	}
	if err != nil {
		return nil, err
	}
	return &order, nil
}

func (r *OrderRepository) Save(ctx context.Context, order models.Order) error {
	order.UpdatedAt = time.Now().UTC()

	// A nil Go slice marshals to `null`, and `$addToSet` cannot apply to a
	// field that is not an array: claiming an unclaimed dish failed with a
	// database error that reached the diner as "unexpected error".
	// Normalised on the way in, so no write path can store one.
	for i := range order.Items {
		if order.Items[i].ClaimedBy == nil {
			order.Items[i].ClaimedBy = []string{}
		}
	}

	_, err := r.orders.UpdateOne(ctx,
		bson.M{"number": order.Number},
		bson.M{"$set": order},
		options.UpdateOne().SetUpsert(true),
	)
	return err
}

// Claim adds or removes a diner from an item.
//
// `$addToSet` rather than `$push`: two people tapping the same dish at the
// same moment is the normal case at a table, and the second tap must not
// charge them twice. The write is atomic in the database rather than a
// read-modify-write here, which would lose one of two simultaneous claims.
func (r *OrderRepository) Claim(ctx context.Context, number, itemID, dinerID string, claim bool) (*models.Order, error) {
	operacion := bson.M{"$addToSet": bson.M{"items.$[renglon].claimedBy": dinerID}}
	if !claim {
		operacion = bson.M{"$pull": bson.M{"items.$[renglon].claimedBy": dinerID}}
	}
	operacion["$set"] = bson.M{"updatedAt": time.Now().UTC()}

	return r.actualizar(ctx, number, operacion,
		options.UpdateOne().SetArrayFilters([]any{bson.M{"renglon.id": itemID}}))
}

func (r *OrderRepository) AddDiner(ctx context.Context, number string, diner models.Diner) (*models.Order, error) {
	// By id, so re-entering from a reloaded page does not duplicate anyone.
	actual, err := r.Get(ctx, number)
	if err != nil {
		return nil, err
	}
	for _, existente := range actual.Diners {
		if existente.ID == diner.ID {
			return actual, nil
		}
	}
	return r.actualizar(ctx, number, bson.M{
		"$push": bson.M{"diners": diner},
		"$set":  bson.M{"updatedAt": time.Now().UTC()},
	})
}

func (r *OrderRepository) SetDinerStatus(ctx context.Context, number, dinerID string, status models.DinerStatus) (*models.Order, error) {
	return r.actualizar(ctx, number, bson.M{
		"$set": bson.M{"diners.$[quien].status": status, "updatedAt": time.Now().UTC()},
	}, options.UpdateOne().SetArrayFilters([]any{bson.M{"quien.id": dinerID}}))
}

func (r *OrderRepository) actualizar(ctx context.Context, number string, operacion bson.M, opciones ...options.Lister[options.UpdateOneOptions]) (*models.Order, error) {
	resultado, err := r.orders.UpdateOne(ctx, bson.M{"number": number}, operacion, opciones...)
	if err != nil {
		return nil, err
	}
	if resultado.MatchedCount == 0 {
		return nil, types.ErrOrderNotFound
	}
	return r.Get(ctx, number)
}

var _ OrderStore = (*OrderRepository)(nil)
