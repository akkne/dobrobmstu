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

func (d Description) Validate(publish bool, source Source) error {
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
	media := "m=audio"
	codecs := []string{"opus/48000/2"}
	video := source != Audio
	if video {
		media = "m=video"
		codecs = []string{"h264/90000", "vp8/90000"}
	}
	var payloads []string
	var sources []string
	var rtxGroup []string
	var codec, rtx, direction, msid bool
	for _, line := range lines {
		switch {
		case strings.HasPrefix(line, "m="):
			profile := strings.Fields(line)
			if payloads != nil || len(profile) < 4 || profile[0] != media || profile[2] != "UDP/TLS/RTP/SAVPF" {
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
			if len(c) == 2 && slices.Contains(payloads, c[0]) {
				format := strings.ToLower(c[1])
				codec = codec || slices.Contains(codecs, format)
				rtx = rtx || format == "rtx/90000"
			}
		case strings.HasPrefix(line, "a=ssrc:"):
			id, _, _ := strings.Cut(strings.TrimPrefix(line, "a=ssrc:"), " ")
			if !validSSRC(id) {
				return unsupported
			}
			if !slices.Contains(sources, id) {
				sources = append(sources, id)
			}
		case strings.HasPrefix(line, "a=ssrc-group:"):
			group := strings.Fields(strings.TrimPrefix(line, "a=ssrc-group:"))
			if !video || rtxGroup != nil || len(group) != 3 || group[0] != "FID" ||
				group[1] == group[2] || !validSSRC(group[1]) || !validSSRC(group[2]) {
				return unsupported
			}
			rtxGroup = group[1:]
		case strings.HasPrefix(line, "a=msid:"):
			if msid {
				return unsupported
			}
			msid = true
		case strings.HasPrefix(line, "a=simulcast:"), strings.HasPrefix(line, "a=rid:"):
			return unsupported
		}
	}
	if !direction || !codec || (rtxGroup == nil && len(sources) > 1) || (rtxGroup != nil && !rtx) {
		return unsupported
	}
	if rtxGroup != nil {
		for _, id := range sources {
			if !slices.Contains(rtxGroup, id) {
				return unsupported
			}
		}
	}
	return nil
}

func validSSRC(id string) bool {
	_, err := strconv.ParseUint(id, 10, 32)
	return err == nil
}
