package types

import (
	"errors"
	"fmt"
)

// Domain errors. Controllers raise these; the error middleware is the only
// place that decides what each one means over HTTP, so the business logic
// never needs to know a status code exists.
var (
	ErrPeyNotConfigured = errors.New("PEY_API_KEY is empty; create one at portal.mipey.mx/developers")
	ErrChargeNotFound   = errors.New("charge not found")
	ErrInvalidSignature = errors.New("invalid webhook signature")

	ErrEmailTaken         = errors.New("email is already registered")
	ErrInvalidCredentials = errors.New("invalid email or password")
	ErrInvalidToken       = errors.New("invalid or expired token")
	ErrUserNotFound       = errors.New("user not found")
	ErrAuthNameRequired   = errors.New("name is required")
	ErrInvalidEmail       = errors.New("invalid email address")
	ErrWeakPassword       = errors.New("password must be at least 8 characters")
	ErrInvalidRole        = errors.New("role must be comensal, mesero, or admin")
)

// PeyError wraps anything Pey answered that we cannot use.
type PeyError struct {
	Message string
	Status  int
	// Body stays out of HTTP responses: it can name the receiving account.
	Body string
}

func (e *PeyError) Error() string { return e.Message }

// TestModeError means the spending guard refused the charge before it ever
// reached Pey.
type TestModeError struct {
	Amount  string
	Ceiling string
}

func (e *TestModeError) Error() string {
	return fmt.Sprintf(
		"test mode: %s MXN is above the %s MXN ceiling; turn PEY_TEST_MODE off to charge for real",
		e.Amount, e.Ceiling,
	)
}

// ErrOCRNotConfigured means OCR_SERVICE_URL is empty.
var ErrOCRNotConfigured = errors.New("OCR_SERVICE_URL is empty; the ticket reader is not reachable")

// OCRError wraps anything the OCR service answered that we cannot use.
type OCRError struct {
	Message string
	Status  int
	Body    string
}

func (e *OCRError) Error() string { return e.Message }

// UnreadableTicketError is an expected outcome, not a fault: the photo did
// not read. It has to reach the diner as "take it again", never as an error.
type UnreadableTicketError struct {
	Reason string
}

func (e *UnreadableTicketError) Error() string { return e.Reason }

// ErrOrderNotFound means the QR or the typed number names no open order.
var ErrOrderNotFound = errors.New("no encontramos una orden abierta con ese número")

// ErrNameRequired: joining a table asks for nothing but a name.
var ErrNameRequired = errors.New("necesitamos tu nombre para que los demás te identifiquen")
