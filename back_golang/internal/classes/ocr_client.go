package classes

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
	"time"

	"github.com/ArmandoArV/DiviEat/back_golang/internal/models"
	"github.com/ArmandoArV/DiviEat/back_golang/internal/types"
)

// OCRClient talks to the Python ticket-reading service.
//
// Reading a ticket means loading a recognition model and running it over a
// photograph, which is seconds of CPU — a different order of magnitude from
// the payment calls, so it gets its own, much longer timeout rather than
// inheriting one sized for an API that answers in milliseconds.
type OCRClient struct {
	baseURL string
	http    *http.Client
}

func NewOCRClient(baseURL string, timeout time.Duration) *OCRClient {
	return &OCRClient{
		baseURL: strings.TrimRight(baseURL, "/"),
		http:    &http.Client{Timeout: timeout},
	}
}

func (c *OCRClient) Configured() bool { return c.baseURL != "" }

// ReadTicket forwards the photo and returns the structured ticket.
//
// The bytes are passed through and never written down on this side either:
// the promise that the image is processed and discarded has to hold at every
// hop, not just the last one.
func (c *OCRClient) ReadTicket(ctx context.Context, photo []byte, filename string) (*models.ReadTicket, error) {
	if !c.Configured() {
		return nil, types.ErrOCRNotConfigured
	}
	if filename == "" {
		filename = "ticket.jpg"
	}

	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	part, err := form.CreateFormFile("foto", filename)
	if err != nil {
		return nil, &types.OCRError{Message: fmt.Sprintf("could not build the upload: %v", err)}
	}
	if _, err := part.Write(photo); err != nil {
		return nil, &types.OCRError{Message: fmt.Sprintf("could not write the upload: %v", err)}
	}
	if err := form.Close(); err != nil {
		return nil, &types.OCRError{Message: fmt.Sprintf("could not close the upload: %v", err)}
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"/ocr/tickets", &body)
	if err != nil {
		return nil, &types.OCRError{Message: fmt.Sprintf("could not build the request: %v", err)}
	}
	req.Header.Set("Content-Type", form.FormDataContentType())

	res, err := c.http.Do(req)
	if err != nil {
		return nil, &types.OCRError{Message: fmt.Sprintf("could not reach the OCR service: %v", err)}
	}
	defer res.Body.Close()

	answer, _ := io.ReadAll(io.LimitReader(res.Body, 4<<20))

	// 422 is not a failure of ours: it means the paper would not read, and
	// the diner needs to be told to retake the photo, not shown an error.
	if res.StatusCode == http.StatusUnprocessableEntity {
		var detail struct {
			Error string `json:"error"`
		}
		_ = json.Unmarshal(answer, &detail)
		if detail.Error == "" {
			detail.Error = "the ticket could not be read"
		}
		return nil, &types.UnreadableTicketError{Reason: detail.Error}
	}

	if res.StatusCode != http.StatusOK {
		return nil, &types.OCRError{
			Message: fmt.Sprintf("the OCR service answered %d", res.StatusCode),
			Status:  res.StatusCode,
			Body:    string(answer),
		}
	}

	var ticket models.ReadTicket
	if err := json.Unmarshal(answer, &ticket); err != nil {
		return nil, &types.OCRError{Message: fmt.Sprintf("unreadable answer: %v", err)}
	}
	return &ticket, nil
}
