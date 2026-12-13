// Package routes is transport only: it validates, delegates and answers.
package routes

import (
	"encoding/json"
	"io"
	"log/slog"

	"github.com/gofiber/fiber/v3"

	"github.com/ArmandoArV/DiviEat/back_golang/internal/config"
	"github.com/ArmandoArV/DiviEat/back_golang/internal/controllers"
	"github.com/ArmandoArV/DiviEat/back_golang/internal/middleware"
	"github.com/ArmandoArV/DiviEat/back_golang/internal/models"
	"github.com/ArmandoArV/DiviEat/back_golang/internal/types"
	"github.com/ArmandoArV/DiviEat/back_golang/internal/utils"
)

func Register(
	app *fiber.App,
	codi *controllers.CodiController,
	ocr *controllers.OCRController,
	orders *controllers.OrdersController,
	auth *controllers.AuthController,
	tokens *utils.TokenManager,
	verifier *utils.WebhookVerifier,
	cfg *config.Config,
) {
	app.Get("/health", func(c fiber.Ctx) error {
		return c.JSON(fiber.Map{
			"ok":            true,
			"peyConfigured": cfg.PeyConfigured(),
			"ocrConfigured": cfg.OCRConfigured(),
			"testMode":      cfg.TestMode,
			"testCeiling":   cfg.TestMaxAmount.Display(),
		})
	})

	// --- la orden -------------------------------------------------------
	// Es la fuente de la verdad de la mesa: lo que ve cada telefono sale de
	// aqui, no de datos horneados en el cliente, que es lo que permite que
	// dos personas compartan una cuenta.
	ordenes := app.Group("/orders")

	ordenes.Get("/:numero", func(c fiber.Ctx) error {
		orden, err := orders.Get(c.Context(), c.Params("numero"))
		if err != nil {
			return err
		}
		return c.JSON(orden)
	})

	// Las mesas sembradas, para la hoja de QR.
	ordenes.Get("/", func(c fiber.Ctx) error {
		return c.JSON(fiber.Map{"demos": orders.Demos()})
	})

	ordenes.Post("/:numero/reset", func(c fiber.Ctx) error {
		orden, err := orders.Reset(c.Context(), c.Params("numero"))
		if err != nil {
			return err
		}
		return c.JSON(orden)
	})

	ordenes.Post("/:numero/diners", func(c fiber.Ctx) error {
		var cuerpo struct {
			Nombre string `json:"nombre"`
		}
		if err := c.Bind().JSON(&cuerpo); err != nil {
			return fiber.NewError(fiber.StatusBadRequest, "cuerpo mal formado")
		}
		orden, idComensal, err := orders.Join(c.Context(), c.Params("numero"), cuerpo.Nombre)
		if err != nil {
			return err
		}
		return c.Status(fiber.StatusCreated).JSON(fiber.Map{
			"orden":    orden,
			"comensal": idComensal,
		})
	})

	ordenes.Post("/:numero/items/:item/claim", func(c fiber.Ctx) error {
		var cuerpo struct {
			Comensal string `json:"comensal"`
			Soltar   bool   `json:"soltar"`
		}
		if err := c.Bind().JSON(&cuerpo); err != nil {
			return fiber.NewError(fiber.StatusBadRequest, "cuerpo mal formado")
		}
		if cuerpo.Comensal == "" {
			return fiber.NewError(fiber.StatusBadRequest, "falta el comensal")
		}
		orden, err := orders.Claim(c.Context(), c.Params("numero"),
			c.Params("item"), cuerpo.Comensal, !cuerpo.Soltar)
		if err != nil {
			return err
		}
		return c.JSON(orden)
	})

	authGroup := app.Group("/auth")

	authGroup.Post("/register", func(c fiber.Ctx) error {
		var in models.RegisterRequest
		if err := c.Bind().JSON(&in); err != nil {
			return fiber.NewError(fiber.StatusBadRequest, "malformed body")
		}
		res, err := auth.Register(c.Context(), in)
		if err != nil {
			return err
		}
		return c.Status(fiber.StatusCreated).JSON(res)
	})

	authGroup.Post("/login", func(c fiber.Ctx) error {
		var in models.LoginRequest
		if err := c.Bind().JSON(&in); err != nil {
			return fiber.NewError(fiber.StatusBadRequest, "malformed body")
		}
		res, err := auth.Login(c.Context(), in)
		if err != nil {
			return err
		}
		return c.JSON(res)
	})

	authGroup.Get("/me", middleware.RequireAuth(tokens), func(c fiber.Ctx) error {
		claims, ok := middleware.AuthClaims(c)
		if !ok {
			return types.ErrInvalidToken
		}
		user, err := auth.Me(c.Context(), claims.Sub)
		if err != nil {
			return err
		}
		return c.JSON(fiber.Map{"user": user})
	})

	codiGroup := app.Group("/codi")

	codiGroup.Post("/charges", func(c fiber.Ctx) error {
		var in models.CreateChargeRequest
		if err := c.Bind().JSON(&in); err != nil {
			return fiber.NewError(fiber.StatusBadRequest, "malformed body")
		}
		if in.Order == "" || in.Diner == "" {
			return fiber.NewError(fiber.StatusBadRequest, "order and diner are required")
		}
		if in.Cents <= 0 {
			return fiber.NewError(fiber.StatusUnprocessableEntity, "cents must be greater than zero")
		}

		charge, err := codi.CreateCharge(c.Context(), in)
		if err != nil {
			return err
		}
		return c.Status(fiber.StatusCreated).JSON(charge)
	})

	codiGroup.Get("/orders/:order/charges", func(c fiber.Ctx) error {
		charges, err := codi.ChargesForOrder(c.Context(), c.Params("order"))
		if err != nil {
			return err
		}
		return c.JSON(charges)
	})

	// The front end never talks to the Python reader directly: one public
	// surface, and the OCR service stays internal.
	app.Post("/tickets/read", func(c fiber.Ctx) error {
		header, err := c.FormFile("foto")
		if err != nil {
			return fiber.NewError(fiber.StatusBadRequest, "send the photo as the `foto` field")
		}
		if header.Size > controllers.MaxPhotoBytes {
			return fiber.NewError(fiber.StatusRequestEntityTooLarge, "the photo is too large")
		}

		archivo, err := header.Open()
		if err != nil {
			return fiber.NewError(fiber.StatusBadRequest, "could not read the upload")
		}
		defer archivo.Close()

		// Held in memory and dropped on return. The promise that the image is
		// processed and discarded has to hold at every hop, not just the last.
		photo, err := io.ReadAll(io.LimitReader(archivo, controllers.MaxPhotoBytes+1))
		if err != nil {
			return fiber.NewError(fiber.StatusBadRequest, "could not read the upload")
		}

		ticket, err := ocr.ReadTicket(c.Context(), photo, header.Filename)
		if err != nil {
			return err
		}
		return c.JSON(fiber.Map{
			"ticket":      ticket,
			"needsReview": ticket.NeedsReview(),
		})
	})

	app.Post("/webhooks/pey/codi", middleware.VerifyWebhook(verifier), func(c fiber.Ctx) error {
		var event models.QRPaymentReceived
		if err := json.Unmarshal(c.Body(), &event); err != nil {
			return fiber.NewError(fiber.StatusBadRequest, "malformed webhook body")
		}

		applied, err := codi.RegisterPayment(c.Context(), event)
		if err != nil {
			return err
		}
		if applied {
			slog.Info("charge paid", "charge", event.CodiQRID, "transaction", event.TransactionID)
		}

		// Always 200. A retry over an already-paid charge is not an error,
		// and answering 4xx would only make Pey insist.
		return c.JSON(fiber.Map{"received": true, "applied": applied})
	})
}
