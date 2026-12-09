package rtc

import (
	"slices"
	"strconv"
	"strings"

	"burmalstu/calling-service/src/contracts"
)

type Description struct {
	Type string `json:"type"`
	SDP  string `json:"sdp"`
}

func failure(status int, code string) error { return &contracts.Error{Status: status, Code: code} }

func (d Description) Validate(publish bool) error {
	typ, dir := "answer", "a=recvonly"
	if publish {
		typ, dir = "offer", "a=sendonly"
	}
	if d.Type != typ || d.SDP == "" {
		return failure(400, "invalid_input")
	}
	if len(d.SDP) > 65536 {
		return failure(413, "payload_too_large")
	}
	raw := strings.ReplaceAll(d.SDP, "\r\n", "\n")
	lines := strings.Split(strings.Trim(raw, "\n"), "\n")
	if lines[0] != "v=0" || strings.ContainsAny(raw, "\r\x00") {
		return failure(400, "invalid_input")
	}
	unsupported := failure(400, "unsupported_media")
	var payloads []string
	var source string
	var opus, direction, msid bool
	for _, line := range lines {
		switch {
		case strings.HasPrefix(line, "m="):
			profile := strings.Fields(line)
			if payloads != nil || len(profile) < 4 || profile[0] != "m=audio" || profile[2] != "UDP/TLS/RTP/SAVPF" {
				return unsupported
			}
			port, err := strconv.ParseUint(profile[1], 10, 16)
			if err != nil || port == 0 {
				return unsupported
			}
			payloads = profile[3:]
		case line == "a=sendonly" || line == "a=recvonly" || line == "a=sendrecv" || line == "a=inactive":
			if direction || line != dir {
				return unsupported
			}
			direction = true
		case strings.HasPrefix(line, "a=rtpmap:") && payloads != nil:
			c := strings.Fields(strings.TrimPrefix(line, "a=rtpmap:"))
			if len(c) == 2 && slices.Contains(payloads, c[0]) && strings.EqualFold(c[1], "opus/48000/2") {
				opus = true
			}
		case strings.HasPrefix(line, "a=ssrc:"):
			id, _, _ := strings.Cut(line, " ")
			if source != "" && source != id {
				return unsupported
			}
			source = id
		case strings.HasPrefix(line, "a=msid:"):
			if msid {
				return unsupported
			}
			msid = true
		case strings.HasPrefix(line, "a=simulcast:"), strings.HasPrefix(line, "a=rid:"):
			return unsupported
		}
	}
	if !direction || !opus {
		return unsupported
	}
	return nil
}
