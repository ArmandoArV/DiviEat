package models

import "github.com/ArmandoArV/DiviEat/back_golang/internal/utils"

// What the OCR service returns for a photographed ticket.
//
// Money arrives as integer cents and stays that way. The Python service, this
// one and the front end all agree on that unit, so there is no point in the
// chain where a bill can lose a cent to a float.

type ReadProduct struct {
	Description string       `json:"descripcion"`
	Quantity    int          `json:"cantidad"`
	Cents       utils.Cents  `json:"importe_centavos"`
	UnitCents   *utils.Cents `json:"precio_unitario_centavos,omitempty"`
	// Drops when the line was repaired against the printed total rather than
	// read cleanly. The review screen uses it to highlight what to check.
	Confidence float64 `json:"confianza"`
	Line       *int    `json:"linea,omitempty"`
}

type Reconciliation struct {
	SumCents        utils.Cents  `json:"suma_productos_centavos"`
	DifferenceCents *utils.Cents `json:"diferencia_centavos,omitempty"`
	Reconciles      bool         `json:"cuadra"`
}

type ReadTicket struct {
	Restaurant     string         `json:"restaurante,omitempty"`
	Date           string         `json:"fecha,omitempty"`
	Folio          string         `json:"folio,omitempty"`
	Table          string         `json:"mesa,omitempty"`
	Diners         *int           `json:"comensales,omitempty"`
	POSProfile     string         `json:"perfil_pos,omitempty"`
	OCREngine      string         `json:"motor_ocr,omitempty"`
	Products       []ReadProduct  `json:"productos"`
	SubtotalCents  *utils.Cents   `json:"subtotal_centavos,omitempty"`
	TaxCents       *utils.Cents   `json:"iva_centavos,omitempty"`
	TipCents       *utils.Cents   `json:"propina_centavos,omitempty"`
	PrintedCents   *utils.Cents   `json:"total_impreso_centavos,omitempty"`
	Reconciliation Reconciliation `json:"cuadre"`
}

// NeedsReview is what the diner screen keys off. A ticket that does not
// reconcile, or that carries a repaired line, has to be looked at before the
// bill opens — that is the whole reason the review screen exists.
func (t ReadTicket) NeedsReview() bool {
	if !t.Reconciliation.Reconciles {
		return true
	}
	for _, p := range t.Products {
		if p.Confidence < 0.8 {
			return true
		}
	}
	return false
}
