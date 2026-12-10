package chatapi

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"

	"burmalstu/chat-service/src/chatstore"
)

// Error is a stable HTTP failure that the browser can localize by Code.
type Error struct {
	Status int
	Code   string
}

func (e *Error) Error() string { return e.Code }

var words = map[string][2]string{
	"unauthorized":         {"Войдите в портал.", "Sign in to the portal."},
	"forbidden":            {"Действие недоступно.", "Permission denied."},
	"participant_removed":  {"Вас отключил преподаватель.", "The lecturer removed you."},
	"admission_expired":    {"Срок допуска истёк.", "Your admission has expired."},
	"not_found":            {"Объект не найден.", "Resource not found."},
	"room_closed":          {"Эфир завершён.", "The lecture has ended."},
	"invalid_input":        {"Проверьте параметры запроса.", "Check the request parameters."},
	"payload_too_large":    {"Сообщение слишком большое.", "Message too large."},
	"message_conflict":     {"Под этим номером сохранён другой текст.", "Different text is stored for this message ID."},
	"identity_unavailable": {"Проверка допуска недоступна.", "Admission verification unavailable."},
	"internal_error":       {"Ошибка сервера.", "Server error."},
	"chat_unavailable":     {"Чат временно недоступен.", "Chat is temporarily unavailable."},
}

func language(header string) string {
	best, choice := 0.0, "ru"
	for _, part := range strings.Split(header, ",") {
		tag, param, _ := strings.Cut(strings.TrimSpace(part), ";")
		base, _, _ := strings.Cut(strings.ToLower(strings.TrimSpace(tag)), "-")
		if base != "en" && base != "ru" {
			continue
		}
		quality := 1.0
		if param != "" {
			value, ok := strings.CutPrefix(strings.TrimSpace(param), "q=")
			q, err := strconv.ParseFloat(value, 64)
			if !ok || err != nil || q < 0 || q > 1 {
				continue
			}
			quality = q
		}
		if quality > best {
			best, choice = quality, base
		}
	}
	return choice
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func storeError(err error) error {
	switch {
	case errors.Is(err, chatstore.ErrMessageConflict):
		return &Error{409, "message_conflict"}
	case errors.Is(err, chatstore.ErrAdmissionExpired):
		return &Error{410, "admission_expired"}
	default:
		return &Error{503, "chat_unavailable"}
	}
}

func writeError(w http.ResponseWriter, r *http.Request, err error) {
	var failure *Error
	if !errors.As(err, &failure) {
		failure = &Error{500, "internal_error"}
	}
	lang := language(r.Header.Get("Accept-Language"))
	w.Header().Set("Content-Language", lang)
	pair, ok := words[failure.Code]
	if !ok {
		pair = words["internal_error"]
	}
	message := pair[0]
	if lang == "en" {
		message = pair[1]
	}
	var id [16]byte
	rand.Read(id[:])
	requestID := hex.EncodeToString(id[:])
	if failure.Status >= 500 {
		log.Printf("requestId=%s code=%s", requestID, failure.Code)
	}
	writeJSON(w, failure.Status, map[string]string{
		"code": failure.Code, "message": message, "requestId": requestID,
	})
}
