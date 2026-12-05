package recipes

import (
	"fmt"
	"strings"
	"testing"

	"github.com/sroberts/sous/internal/identity"
)

// omeletteGraph is a quick dish of one-minute actions, each using what the
// one before made, with no holds: each is meant to follow straight on.
func omeletteGraph(t *testing.T, s *Service, ann identity.Caller) (Recipe, GraphInput) {
	t.Helper()
	steps := []string{"Beat the eggs.", "Heat the pan.", "Melt the butter.", "Pour in the eggs.", "Fold the omelette.", "Turn it out."}
	timing := make([]*StepTiming, len(steps))
	for i := range timing {
		timing[i] = &StepTiming{Minutes: ref(1)}
	}
	r := create(t, s, ann, RecipeInput{Title: "Omelette", Ingredients: []string{"3 eggs"}, Steps: steps, StepTiming: timing})
	one := 1
	g := GraphInput{Status: GraphVerified, ServeItemID: "omelette",
		Items: []GraphItem{{ID: "eggs", Kind: "ingredient", Label: "eggs", Ingredient: &one}}}
	prev := "eggs"
	for i, st := range steps {
		out := fmt.Sprintf("o%d", i)
		kind := "intermediate"
		if i == len(steps)-1 {
			out, kind = "omelette", "final"
		}
		g.Items = append(g.Items, GraphItem{ID: out, Kind: kind, Label: out})
		g.Nodes = append(g.Nodes, ActionNode{ID: fmt.Sprintf("a%d", i), Source: SourceSpan{Step: i + 1, Start: 0, End: len(st)},
			Text: st, Action: label("heat"), Inputs: []string{prev}, Outputs: []string{out},
			Duration: label(Duration{1, 1, 1}), Attention: label("active"), Equipment: burner()})
		prev = out
	}
	return r, g
}

// A dish planned from its graph stays together when the cook is busy with
// another: its actions follow one another at once, a minute each, rather
// than each waiting for a five-minute gap in the other dish's work (#105).
func TestPlanGraphKeepsDishTogether(t *testing.T) {
	s := newTestService(t)
	ann := person(t, s, "Ann")
	om, g := omeletteGraph(t, s, ann)
	if _, err := s.SetRecipeGraph(ctx, ann, om.ID, om.Version, 0, g); err != nil {
		t.Fatal(err)
	}
	// Hands-on work right up to serving, planned from its steps.
	busy := create(t, s, ann, RecipeInput{Title: "Stir-fry", Ingredients: []string{"1 lb beef"},
		Steps:      []string{"Slice the beef.", "Chop the vegetables.", "Stir-fry the beef.", "Stir-fry the vegetables.", "Toss and plate."},
		StepTiming: []*StepTiming{{Minutes: ref(7)}, {Minutes: ref(6)}, {Minutes: ref(4)}, {Minutes: ref(3)}, {Minutes: ref(2)}}})
	m := mealOf(t, s, ann, busy.ID, om.ID)
	p, err := s.MealPlan(ctx, ann, m.ID, planNow)
	if err != nil {
		t.Fatal(err)
	}
	var first, last string
	for _, task := range p.Tasks {
		if !strings.HasPrefix(task.Key, m.Items[1].ID+":g:") {
			continue
		}
		if first == "" || task.Start < first {
			first = task.Start
		}
		if task.End > last {
			last = task.End
		}
	}
	if span := at(t, last).Sub(at(t, first)).Minutes(); span > 6+dishSlack {
		t.Errorf("the omelette is spread over %v minutes, want at most %d: %s", span, 6+dishSlack, dump(p.Tasks))
	}
	if early := at(t, m.ServeAt).Sub(at(t, last)).Minutes(); early > dishSlack+22 {
		t.Errorf("the omelette is ready %v minutes before serving", early)
	}
	if !p.OnTime {
		t.Errorf("late: %s", dump(p.LateDishes))
	}
	for _, w := range p.Warnings {
		if w.Code == "waits" || w.Code == "conflict" {
			t.Errorf("warning: %s", w.Message)
		}
	}
}
