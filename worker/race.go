//go:build wasip1

package main

import (
	"encoding/json"
	"errors"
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
	Load  [6]int `json:"load"`
	Keys  int    `json:"keys"`
	Track int    `json:"track"`
	V     int    `json:"v"`
	// Seat a driver had before this loop started, and whether the host races
	Seat  int    `json:"seat,omitempty"`
	Busy  bool   `json:"busy,omitempty"`
	Frame string `json:"frame,omitempty"`
	owner string
	seen  int64
}
type roomState struct {
	Slots [4]*driver `json:"slots"`
	Frame string     `json:"frame,omitempty"`
	// Run tells the screens apart which loop speaks. Rest announces a new one.
	Run  int64 `json:"run"`
	Rest bool  `json:"rest,omitempty"`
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
		} else if !d.Host && d.Seat > 0 && d.Seat < 4 && r.Slots[d.Seat] == nil {
			idx = d.Seat
		} else if !d.Host && now-r.Run > 1500 {
			// Newcomers wait a moment, so that nobody loses a seat to them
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
	d.Busy = d.Busy && d.Host
	d.Seat = 0
	d.Frame = ""
	d.seen = now
	d.Track = min(len(fastest)-1, max(0, d.Track))
	d.V = min(999, max(0, d.V))
	// Standard car: rig, then paint, rim, light, finish and trail for the looks
	for j, m := range []int{2, 23, 10, 16, 5, 5} {
		d.Load[j] = min(m, max(0, d.Load[j]))
	}
	r.Slots[idx] = &d
	return true
}

// Leafen ends a run after 36,000 calls to it or an hour, and starts the next
// one five seconds later with an empty memory. A room therefore keeps a beat:
// it sleeps, hears everything that waits with one call and answers with one
// more at most. That is about 45 calls a second in a race. A race takes at
// most 333 seconds, or 15,100 calls. The loop starts afresh by itself between
// two races as soon as another one might not fit any more.
const (
	raceBeat  = 44 * time.Millisecond
	lobbyBeat = 150 * time.Millisecond
	mostCalls = 18000
	mostTime  = 50 * time.Minute
)

//go:wasmimport extism:host/env free
func free(offset uint64)

var calls int

// askRoom is ask for the calls of the loop. It gives the memory of the request
// and the answer back, or every call would take longer than the one before.
func askRoom(host func(uint64) uint64, request, answer any) error {
	calls++
	payload, err := json.Marshal(request)
	if err != nil {
		return err
	}
	in := store(payload)
	out := host(in)
	data := load(out)
	free(in)
	free(out)
	refused := struct {
		Error string `json:"error"`
	}{}
	if json.Unmarshal(data, &refused) == nil && refused.Error != "" {
		return errors.New(refused.Error)
	}
	return json.Unmarshal(data, answer)
}

func (r *roomState) tell() error {
	b, err := json.Marshal(r)
	if err != nil {
		return err
	}
	return askRoom(leafenRoomSend, map[string]any{"message": string(b)}, &struct{}{})
}

//go:wasmexport race
func race() int32 {
	if readTold().Room == "" {
		return output(false)
	}
	began := time.Now()
	turn := began
	quiet := began
	r := roomState{Run: began.UnixMilli()}
	var last int64
	dirty := false
	for {
		busy := r.Slots[0] != nil && r.Slots[0].Busy
		beat, wait := lobbyBeat, 300
		if busy {
			beat, wait = raceBeat, 20
			quiet = turn
		}
		if d := beat - time.Since(turn); d > 0 {
			time.Sleep(d)
		}
		turn = time.Now()
		var n roomHeard
		if askRoom(leafenRoomNext, map[string]any{"waitMs": wait}, &n) != nil || n.Stop {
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
		// Three seconds of results or lobby, and the next race might not fit
		if !busy && turn.Sub(quiet) > 3*time.Second && (calls > mostCalls || turn.Sub(began) > mostTime) {
			r.Rest = true
			_ = r.tell()
			return output(true)
		}
		if dirty || now-last > 1000 {
			if r.tell() != nil {
				return output(false)
			}
			last = now
			dirty = false
			r.Frame = ""
		}
	}
}

// No standard car can finish three laps faster: the length of the course at
// the highest speed the simulation allows, rounded down.
var fastest = [12]int{61000, 65000, 74000, 50000, 45000, 70000, 65000, 65000, 54000, 73000, 55000, 67000}

type record struct {
	Track int `json:"track"`
	MS    int `json:"ms"`
	Car   int `json:"car"`
}

//go:wasmexport submit
func submit() int32 {
	t := readTold()
	var rec record
	if t.Person == nil || json.Unmarshal(t.Input, &rec) != nil || rec.Track < 0 || rec.Track >= len(fastest) || rec.Car < 0 || rec.Car > 2 || rec.MS < fastest[rec.Track] || rec.MS > 331000 {
		return output(false)
	}
	err := exec("INSERT INTO records (course,person,driver,ms,car) VALUES (?,?,?,?,?) ON CONFLICT(course,person) DO UPDATE SET ms=excluded.ms,driver=excluded.driver,car=excluded.car WHERE excluded.ms < records.ms", rec.Track, t.Person.ID, t.Person.Name, rec.MS, rec.Car)
	return output(err == nil)
}

//go:wasmexport board
func board() int32 {
	t := readTold()
	var rec record
	if t.Person == nil || json.Unmarshal(t.Input, &rec) != nil || rec.Track < 0 || rec.Track >= len(fastest) {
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
