//go:build wasip1

package main

import (
	"encoding/json"
	"strings"
	"time"
)

func main() {}

type driver struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Host  bool   `json:"host"`
	Ready bool   `json:"ready"`
	Bye   bool   `json:"bye,omitempty"`
	Load  [4]int `json:"load"`
	Keys  int    `json:"keys"`
	Track int    `json:"track"`
	Frame string `json:"frame,omitempty"`
	owner string
	seen  int64
}
type roomState struct {
	Slots [4]*driver `json:"slots"`
	Frame string     `json:"frame,omitempty"`
}

func (r *roomState) accept(s roomSender, msg string, now int64) bool {
	var d driver
	if len(msg) > 12500 || json.Unmarshal([]byte(msg), &d) != nil || len(d.ID) != 16 || strings.Trim(d.ID, "0123456789abcdef") != "" {
		return false
	}
	if s.Guest != "" {
		d.owner = "g" + s.Guest
		d.Host = false
	} else if s.Person != "" {
		d.owner = "p" + s.Person
	} else {
		return false
	}
	d.Name = string([]rune(s.Name)[:min(20, len([]rune(s.Name)))])
	idx := -1
	for i, v := range r.Slots {
		if v == nil {
			continue
		}
		if v.owner == d.owner {
			if v.ID != d.ID {
				return false
			}
			idx = i
		} else if v.ID == d.ID {
			return false
		}
	}
	if d.Bye {
		if idx < 0 {
			return false
		}
		r.Slots[idx] = nil
		if idx == 0 {
			r.Frame = ""
		}
		return true
	}
	if idx < 0 {
		if d.Host && r.Slots[0] == nil {
			idx = 0
		} else if !d.Host {
			for i := 1; i < 4; i++ {
				if r.Slots[i] == nil {
					idx = i
					break
				}
			}
		}
	}
	if idx < 0 {
		return false
	}
	if idx == 0 && len(d.Frame) > 0 {
		r.Frame = d.Frame
	}
	d.Host = idx == 0
	d.Frame = ""
	d.seen = now
	d.Track = min(2, max(0, d.Track))
	for j, m := range []int{2, 6, 3, 4} {
		d.Load[j] = min(m, max(0, d.Load[j]))
	}
	r.Slots[idx] = &d
	return true
}

//go:wasmexport race
func race() int32 {
	if readTold().Room == "" {
		return output(false)
	}
	var r roomState
	var last int64
	dirty := false
	for {
		wait := 300
		if dirty {
			wait = 25
		}
		n, err := roomNext(wait)
		if err != nil || n.Stop {
			return output(true)
		}
		now := time.Now().UnixMilli()
		for i, v := range r.Slots {
			if v != nil && now-v.seen > 9000 {
				r.Slots[i] = nil
				dirty = true
				if i == 0 {
					r.Frame = ""
				}
			}
		}
		for i, s := range n.Messages {
			if i < len(n.Senders) && r.accept(n.Senders[i], s, now) {
				dirty = true
			}
		}
		if (dirty && now-last >= 23) || now-last > 1000 {
			b, _ := json.Marshal(r)
			if roomSend(string(b)) != nil {
				return output(false)
			}
			last = now
			dirty = false
			r.Frame = ""
		}
	}
}

type record struct {
	Track int `json:"track"`
	MS    int `json:"ms"`
	Car   int `json:"car"`
}

//go:wasmexport submit
func submit() int32 {
	t := readTold()
	var rec record
	if t.Person == nil || json.Unmarshal(t.Input, &rec) != nil || rec.Track < 0 || rec.Track > 2 || rec.Car < 0 || rec.Car > 2 || rec.MS < []int{61000, 65000, 74000}[rec.Track] || rec.MS > 331000 {
		return output(false)
	}
	err := exec("INSERT INTO records (course,person,driver,ms,car) VALUES (?,?,?,?,?) ON CONFLICT(course,person) DO UPDATE SET ms=excluded.ms,driver=excluded.driver,car=excluded.car WHERE excluded.ms < records.ms", rec.Track, t.Person.ID, t.Person.Name, rec.MS, rec.Car)
	return output(err == nil)
}

//go:wasmexport board
func board() int32 {
	t := readTold()
	var rec record
	if t.Person == nil || json.Unmarshal(t.Input, &rec) != nil || rec.Track < 0 || rec.Track > 2 {
		return output(false)
	}
	data, err := rows("SELECT driver,ms,car,person=? FROM records WHERE course=? ORDER BY ms,driver LIMIT 20", t.Person.ID, rec.Track)
	if err != nil {
		return output(false)
	}
	if data == nil {
		return output([]string{})
	}
	return output(data)
}
