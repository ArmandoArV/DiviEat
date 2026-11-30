package controllers

import (
	"context"

	"github.com/ArmandoArV/DiviEat/back_golang/internal/classes"
	"github.com/ArmandoArV/DiviEat/back_golang/internal/models"
	"github.com/ArmandoArV/DiviEat/back_golang/internal/types"
)

// A phone photo runs 3-5 MB. Past this it is a mistake or an abuse, and
// neither is worth seconds of someone else's CPU.
const MaxPhotoBytes = 12 << 20

type OCRController struct {
	ocr *classes.OCRClient
}

func NewOCRController(ocr *classes.OCRClient) *OCRController {
	return &OCRController{ocr: ocr}
}

func (c *OCRController) ReadTicket(ctx context.Context, photo []byte, filename string) (*models.ReadTicket, error) {
	if len(photo) == 0 {
		return nil, &types.UnreadableTicketError{Reason: "the photo arrived empty"}
	}
	if len(photo) > MaxPhotoBytes {
		return nil, &types.UnreadableTicketError{
			Reason: "the photo is too large; take it again at a lower resolution",
		}
	}
	return c.ocr.ReadTicket(ctx, photo, filename)
}
