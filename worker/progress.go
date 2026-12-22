//go:build wasip1

package main

import (
	"encoding/json"
	"strconv"
	"strings"
)

// Progress of the career, one row per member. The person comes from Leafen,
// never from the screen. A screen that writes names the revision it read; when
// another device wrote in between, it gets the newer save back, joins both and
// tries again.

const saveLimit = 16000

type career struct {
	V int               `json:"v"`
	E map[string][5]int `json:"e"`
	F []string          `json:"f"`
	N map[string]int    `json:"n"`
	S []string          `json:"s"`
	U int               `json:"u"`
	B struct {
		Rig   int     `json:"rig"`
		Parts [5]*int `json:"parts"`
		Look  [5]int  `json:"look"`
	} `json:"b"`
	O *struct {
		Sound bool   `json:"sound"`
		Music bool   `json:"music"`
		Low   bool   `json:"low"`
		Lang  string `json:"lang"`
		Load  [6]int `json:"load"`
	} `json:"o,omitempty"`
}

type kept struct {
	OK  bool            `json:"ok"`
	Rev int             `json:"rev"`
	Doc json.RawMessage `json:"doc"`
	Bad bool            `json:"bad,omitempty"`
}

func within(v, top int) bool { return v >= 0 && v <= top }

// words checks a list of short ids: a letter out of kinds and up to two digits
func words(list []string, kinds string, most int) bool {
	if len(list) > most {
		return false
	}
	for _, id := range list {
		if len(id) < 2 || len(id) > 3 || !strings.Contains(kinds, id[:1]) || strings.Trim(id[1:], "0123456789") != "" {
			return false
		}
	}
	return true
}

func (c *career) valid() bool {
	const lots = 9000000
	if c.V != 1 || !within(c.U, lots) || len(c.E) > 42 || len(c.N) > 12 {
		return false
	}
	for k, r := range c.E {
		n, err := strconv.Atoi(k)
		if err != nil || !within(n, 41) || !within(r[0], 3) || !within(r[1], lots) || !within(r[2], 1) || !within(r[3], lots) || !within(r[4], lots) {
			return false
		}
	}
	for k, v := range c.N {
		if len(k) > 8 || !within(v, lots) {
			return false
		}
	}
	if !words(c.F, "LTFR", 61) || !words(c.S, "rpnwlfst", 160) || !within(c.B.Rig, 8) {
		return false
	}
	for i, p := range c.B.Parts {
		if p != nil && (*p < i*8 || *p > i*8+7) {
			return false
		}
	}
	for _, v := range c.B.Look {
		if !within(v, 40) {
			return false
		}
	}
	if c.O != nil {
		if len(c.O.Lang) > 8 {
			return false
		}
		for _, v := range c.O.Load {
			if !within(v, 40) {
				return false
			}
		}
	}
	return true
}

func stored(person string) (kept, error) {
	data, err := rows("SELECT rev,doc FROM progress WHERE person=?", person)
	if err != nil || len(data) == 0 {
		return kept{OK: true}, err
	}
	var k kept
	var text string
	if json.Unmarshal(data[0][0], &k.Rev) != nil || json.Unmarshal(data[0][1], &text) != nil {
		return k, nil
	}
	if json.Valid([]byte(text)) {
		k.Doc = json.RawMessage(text)
	} else {
		k.Bad = true
	}
	k.OK = true
	return k, nil
}

//go:wasmexport progress
func progress() int32 {
	t := readTold()
	if t.Person == nil {
		return output(false)
	}
	k, err := stored(t.Person.ID)
	if err != nil {
		return output(false)
	}
	return output(k)
}

//go:wasmexport keep
func keep() int32 {
	t := readTold()
	var in struct {
		Rev int    `json:"rev"`
		Doc career `json:"doc"`
	}
	if t.Person == nil || len(t.Input) > saveLimit || json.Unmarshal(t.Input, &in) != nil || in.Rev < 0 || !in.Doc.valid() {
		return output(false)
	}
	text, err := json.Marshal(in.Doc)
	if err != nil {
		return output(false)
	}
	// A save that cannot be read any more is kept under another name
	_, _ = change("INSERT INTO progress (person,rev,doc) SELECT 'damaged:'||person,rev,doc FROM progress WHERE person=? AND NOT json_valid(doc) ON CONFLICT(person) DO UPDATE SET rev=excluded.rev,doc=excluded.doc", t.Person.ID)
	var n int
	if in.Rev == 0 {
		n, err = change("INSERT INTO progress (person,rev,doc) VALUES (?,1,?) ON CONFLICT(person) DO NOTHING", t.Person.ID, string(text))
	} else {
		n, err = change("UPDATE progress SET rev=rev+1,doc=? WHERE person=? AND rev=?", string(text), t.Person.ID, in.Rev)
	}
	if err != nil {
		return output(false)
	}
	if n > 0 {
		return output(kept{OK: true, Rev: in.Rev + 1})
	}
	k, err := stored(t.Person.ID)
	if err != nil {
		return output(false)
	}
	k.OK = false
	return output(k)
}
