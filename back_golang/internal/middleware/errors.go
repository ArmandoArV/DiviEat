// Package middleware turns domain errors into HTTP answers and guards the
// webhook. It is the only place that knows status codes exist.
package middleware

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/gofiber/fiber/v3"

	"github.com/ArmandoArV/DiviEat/back_golang/internal/types"
)

// ErrorHandler maps what the controllers raise onto status codes.
func ErrorHandler(c fiber.Ctx, err error) error {
	status, message := http.StatusInternalServerError, "unexpected error"

	var peyErr *types.PeyError
	var testErr *types.TestModeError
	var ocrErr *types.OCRError
	var unreadable *types.UnreadableTicketError

	switch {
	case errors.Is(err, types.ErrPeyNotConfigured):
		status, message = http.StatusServiceUnavailable, err.Error()

	case errors.Is(err, types.ErrInvalidSignature),
		errors.Is(err, types.ErrInvalidCredentials),
		errors.Is(err, types.ErrInvalidToken):
		status, message = http.StatusUnauthorized, err.Error()

	case errors.Is(err, types.ErrOrderNotFound):
		status, message = http.StatusNotFound, err.Error()

	case errors.Is(err, types.ErrNameRequired):
		status, message = http.StatusBadRequest, err.Error()

	case errors.Is(err, types.ErrChargeNotFound),
		errors.Is(err, types.ErrUserNotFound):
		status, message = http.StatusNotFound, err.Error()

	case errors.Is(err, types.ErrEmailTaken):
		status, message = http.StatusConflict, err.Error()

	case errors.Is(err, types.ErrAuthNameRequired),
		errors.Is(err, types.ErrInvalidEmail),
		errors.Is(err, types.ErrWeakPassword),
		errors.Is(err, types.ErrInvalidRole):
		status, message = http.StatusBadRequest, err.Error()

	case errors.As(err, &testErr):
		status, message = http.StatusUnprocessableEntity, testErr.Error()

	case errors.Is(err, types.ErrOCRNotConfigured):
		status, message = http.StatusServiceUnavailable, err.Error()

	// Not a fault: the paper would not read. The diner gets told to retake
	// the photo, which is a different thing from the server breaking.
	case errors.As(err, &unreadable):
		status, message = http.StatusUnprocessableEntity, unreadable.Error()

	case errors.As(err, &ocrErr):
		slog.Error("ocr call failed", "status", ocrErr.Status, "body", ocrErr.Body)
		status, message = http.StatusBadGateway, ocrErr.Message

	case errors.As(err, &peyErr):
		// Pey's body goes to the log, never to the response: it can name the
		// account that receives the money.
		slog.Error("pey call failed", "status", peyErr.Status, "body", peyErr.Body)
		status, message = http.StatusBadGateway, peyErr.Message

	default:
		var fiberErr *fiber.Error
		if errors.As(err, &fiberErr) {
			status, message = fiberErr.Code, fiberErr.Message
		} else {
			slog.Error("unhandled error", "err", err)
		}
	}

	return c.Status(status).JSON(fiber.Map{"error": message})
}
