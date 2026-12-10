package web

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"

	"burmalstu/calling-service/src/contracts"
)

var messages = map[string][2]string{
	"invalid_input":         {"Проверьте параметры запроса.", "Check the request parameters."},
	"forbidden":             {"Действие недоступно.", "Permission denied."},
	"unauthorized":          {"Войдите в портал.", "Sign in to the portal."},
	"not_found":             {"Объект не найден.", "Resource not found."},
	"invalid_invitation":    {"Приглашение недействительно.", "Invalid invitation."},
	"participant_removed":   {"Участник отключён.", "Participant removed."},
	"lesson_unavailable":    {"Для этого занятия конференция недоступна.", "A conference is unavailable for this class."},
	"room_not_started":      {"Преподаватель ещё не начал эфир.", "The lecturer has not started the session yet."},
	"room_closed":           {"Эфир завершён.", "Room closed."},
	"room_full":             {"Все места заняты.", "Room is full."},
	"admission_exists":      {"Уже есть активный допуск.", "An admission is already active."},
	"admission_expired":     {"Срок допуска истёк.", "Admission expired."},
	"invite_changed":        {"Версия ссылки изменилась.", "Invitation version changed."},
	"active_room_exists":    {"Уже есть открытая комната.", "A room is already open."},
	"id_conflict":           {"Идентификатор уже использован.", "This identifier is already in use."},
	"chat_unavailable":      {"Чат временно недоступен.", "Chat is temporarily unavailable."},
	"message_conflict":      {"Под этим номером сохранён другой текст.", "Different text is stored for this message ID."},
	"concurrent_update":     {"Повторите запрос после обновления.", "Refresh and retry."},
	"identity_unavailable":  {"Сервис входа недоступен.", "The identity service is unavailable."},
	"media_unavailable":     {"Аудиосервис недоступен.", "Audio service unavailable."},
	"publisher_unavailable": {"Ожидание преподавателя.", "Waiting for the presenter."},
	"payload_too_large":     {"Слишком большой запрос.", "Request body is too large."},
	"unsupported_media":     {"Формат медиа не поддерживается.", "Unsupported media."},
	"connection_exists":     {"Соединение уже открыто.", "A connection already exists."},
	"connection_expired":    {"Соединение истекло.", "Connection expired."},
	"negotiation_conflict":  {"Параметры соединения изменились.", "Connection parameters changed."},
	"rate_limited":          {"Повторите позже.", "Try again later."},
}

func language(header string) (string, int) {
	best := -1.0
	selected := "ru"
	for _, entry := range strings.Split(header, ",") {
		tag, params, _ := strings.Cut(strings.TrimSpace(entry), ";")
		base, _, _ := strings.Cut(strings.ToLower(strings.TrimSpace(tag)), "-")
		if base != "ru" && base != "en" {
			continue
		}
		q := 1.0
		if params != "" {
			name, raw, ok := strings.Cut(strings.TrimSpace(params), "=")
			if !ok || !strings.EqualFold(name, "q") {
				continue
			}
			var err error
			q, err = strconv.ParseFloat(raw, 64)
			if err != nil || q <= 0 || q > 1 {
				continue
			}
		}
		if q > best {
			best = q
			selected = base
		}
	}
	if selected == "en" {
		return selected, 1
	}
	return selected, 0
}

func failure(w http.ResponseWriter, r *http.Request, err error) {
	var issue *contracts.Error
	if !errors.As(err, &issue) {
		issue = &contracts.Error{Status: 500, Code: "internal_error"}
	}
	lang, index := language(strings.Join(r.Header.Values("Accept-Language"), ","))
	text, ok := messages[issue.Code]
	if !ok {
		text = [2]string{"Сервис временно недоступен.", "Service temporarily unavailable."}
	}
	var id [16]byte
	rand.Read(id[:])
	requestID := hex.EncodeToString(id[:])
	if issue.Status >= 500 {
		log.Printf("request %s: %s", requestID, issue.Code)
	}
	w.Header().Set("Content-Language", lang)
	if issue.Code == "publisher_unavailable" {
		w.Header().Set("Retry-After", "2")
	}
	if issue.Code == "rate_limited" {
		w.Header().Set("Retry-After", "1")
	}
	reply(w, issue.Status, map[string]string{"code": issue.Code, "message": text[index], "requestId": requestID})
}

func reply(w http.ResponseWriter, status int, data any) {
	if data != nil {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
	}
	w.WriteHeader(status)
	if data != nil {
		_ = json.NewEncoder(w).Encode(data)
	}
}
