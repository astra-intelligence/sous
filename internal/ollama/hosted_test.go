package ollama

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

// A hosted llm behind Outpost (Anthropic's) takes response_format only as
// strict json_schema and refuses temperature 0 on its newer models: the
// draft asks strictly, and asks again without a temperature when told to.
func TestOutpostHostedLLM(t *testing.T) {
	var temps []any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		json.NewDecoder(r.Body).Decode(&body)
		rf, _ := body["response_format"].(map[string]any)
		js, _ := rf["json_schema"].(map[string]any)
		if js["strict"] != true {
			w.WriteHeader(http.StatusBadRequest)
			w.Write([]byte(`{"error":{"message":"response_format.json_schema.strict: Field required"}}`))
			return
		}
		t, has := body["temperature"]
		temps = append(temps, t)
		if has {
			w.WriteHeader(http.StatusBadRequest)
			w.Write([]byte(`{"error":{"message":"temperature: must be 1 for this model"}}`))
			return
		}
		w.Write([]byte(`{"choices":[{"message":{"content":"{\"serve\":\"x\"}"}}]}`))
	}))
	defer srv.Close()
	c := NewOutpost(srv.URL, "oai_secret")
	out, err := c.Generate(context.Background(), "p", map[string]any{"type": "object"})
	if err != nil || string(out) != `{"serve":"x"}` {
		t.Fatalf("generate: %s %v", out, err)
	}
	if len(temps) != 2 || temps[0] == nil || temps[1] != nil {
		t.Errorf("temperatures sent: %v, want 0 then none", temps)
	}
}

// Any other refusal isn't asked again.
func TestOutpostOtherRefusalNotRetried(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.WriteHeader(http.StatusBadRequest)
		w.Write([]byte(`{"error":{"message":"Schema is too complex for compilation"}}`))
	}))
	defer srv.Close()
	if _, err := NewOutpost(srv.URL, "t").Generate(context.Background(), "p", map[string]any{}); err == nil || calls != 1 {
		t.Errorf("err %v after %d calls, want an error after 1", err, calls)
	}
}
