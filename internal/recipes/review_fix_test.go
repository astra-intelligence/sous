package recipes

import (
	"errors"
	"strings"
	"testing"
)

// A correction to a value label drops the alternatives the model weighed for
// the old value, as it does for the pointer labels.
func TestFillLabelDropsOldAlternatives(t *testing.T) {
	n := ActionNode{Action: Label[string]{Value: "heat", Source: "jev",
		Alternatives: []Alternative[string]{{Value: "combine", Probability: 0.3}}}}
	if err := fillLabel(&n, "action", `"prep"`, "user", 1, nil, nil, nil); err != nil {
		t.Fatal(err)
	}
	if n.Action.Value != "prep" || n.Action.Source != "user" || n.Action.Alternatives != nil {
		t.Errorf("action = %+v, want prep from user with no alternatives", n.Action)
	}
}

// A graph whose words have changed leaves the review queue: its questions
// can't be answered until it's drafted again.
func TestReviewQueueSkipsStale(t *testing.T) {
	s := upgradeService(t, &fakeGen{drafts: []StructureDraft{toastDraft()}}, &fakeDec{answers: toastAnswers()})
	ann := person(t, s, "Ann")
	r := tinyRecipe(t, s, ann)
	if _, err := s.UpgradeRecipe(ctx, ann, UpgradeRequest{ID: r.ID}); err != nil {
		t.Fatal(err)
	}
	if page, _ := s.ReviewItems(ctx, ann, ReviewQuery{}); page.Remaining == 0 {
		t.Fatal("nothing to review to begin with")
	}
	r, _ = s.Get(ctx, ann, r.ID)
	if _, err := s.Update(ctx, ann, r.ID, r.Version, RecipePatch{Steps: Some([]string{"Heat the oven to 400°F.", "Grill the bread for 5 minutes, then butter it."})}); err != nil {
		t.Fatal(err)
	}
	if page, err := s.ReviewItems(ctx, ann, ReviewQuery{}); err != nil || page.Remaining != 0 {
		t.Errorf("stale graph still queued: %v %s", err, dump(page))
	}
}

// A confirmed label held by pointer (equipment) keeps its review when a
// later save answers something else: the "before" graph used to carry
// stamps over shared its labels with the one being saved.
func TestReviewStampSurvivesLaterSave(t *testing.T) {
	answers := toastAnswers()
	answers["Toast the"]["equipment"] = ranked{"oven", 0.5}
	s := upgradeService(t, &fakeGen{drafts: []StructureDraft{toastDraft()}}, &fakeDec{answers: answers})
	ann := person(t, s, "Ann")
	r := tinyRecipe(t, s, ann)
	res, err := s.UpgradeRecipe(ctx, ann, UpgradeRequest{ID: r.ID})
	if err != nil {
		t.Fatal(err)
	}
	var eq any
	for _, n := range res.Graph.Graph.Nodes {
		if n.ID == "toast" {
			eq = n.Equipment.Value
		}
	}
	out, err := s.ResolveReview(ctx, ann, ResolveRequest{RecipeID: r.ID, GraphVersion: res.Graph.Graph.Version,
		Items: []ResolveChoice{{NodeID: "toast", Field: "equipment", Value: eq}}})
	if err != nil {
		t.Fatal(err)
	}
	out, err = s.ResolveReview(ctx, ann, ResolveRequest{RecipeID: r.ID, GraphVersion: out.Graph.Graph.Version,
		Items: []ResolveChoice{{NodeID: "toast", Field: "attention", Value: "passive"}}})
	if err != nil {
		t.Fatal(err)
	}
	for _, n := range out.Graph.Graph.Nodes {
		if n.ID == "toast" && n.Equipment.ReviewedBy == nil {
			t.Errorf("the confirmed equipment lost its review: %s", dump(n.Equipment))
		}
	}
}

// Choosing "a check now and then" in review, with nothing saying how
// often, mustn't leave a graph its own check refuses.
func TestReviewIntermittentGetsInterval(t *testing.T) {
	s := upgradeService(t, &fakeGen{drafts: []StructureDraft{toastDraft()}}, &fakeDec{answers: toastAnswers()})
	ann := person(t, s, "Ann")
	r := tinyRecipe(t, s, ann)
	res, err := s.UpgradeRecipe(ctx, ann, UpgradeRequest{ID: r.ID})
	if err != nil {
		t.Fatal(err)
	}
	id := ""
	for _, n := range res.Graph.Graph.Nodes {
		if n.CheckInterval == nil && n.Attention.Value != AttentionIntermittent {
			id = n.ID
		}
	}
	if id == "" {
		t.Fatal("no action without an interval to try")
	}
	out, err := s.ResolveReview(ctx, ann, ResolveRequest{RecipeID: r.ID, GraphVersion: res.Graph.Graph.Version,
		Items: []ResolveChoice{{NodeID: id, Field: "attention", Value: "intermittent"}}})
	if err != nil {
		t.Fatal(err)
	}
	for _, n := range out.Graph.Graph.Nodes {
		if n.ID == id && (n.CheckInterval == nil || n.CheckInterval.Value != defaultCheckMin || n.CheckInterval.ReviewedBy == nil) {
			t.Errorf("no interval for a check now and then: %s", dump(n.CheckInterval))
		}
	}
	for _, e := range out.Graph.Check.Errors {
		if e.Code == "no_check_interval" {
			t.Errorf("the check refuses it: %s", e.Message)
		}
	}
}

// Fixing a word in one step and drafting again keeps what someone reviewed
// of the actions whose words didn't change, and only those.
func TestRedraftKeepsReview(t *testing.T) {
	second := toastDraft()
	second.Nodes[0].Quote = "Heat the oven to 425°F."
	s := upgradeService(t, &fakeGen{drafts: []StructureDraft{toastDraft(), second}}, &fakeDec{answers: toastAnswers()})
	ann := person(t, s, "Ann")
	r := tinyRecipe(t, s, ann)
	res, err := s.UpgradeRecipe(ctx, ann, UpgradeRequest{ID: r.ID, Mode: UpgradeApply})
	if err != nil {
		t.Fatal(err)
	}
	burner := []EquipmentClaim{{Resource: ResBurner, Count: 1, Scope: "whole_node"}}
	if _, err := s.ResolveReview(ctx, ann, ResolveRequest{RecipeID: r.ID, GraphVersion: res.Graph.Graph.Version, Items: []ResolveChoice{
		{NodeID: "toast", Field: "equipment", Value: burner},
		{NodeID: "preheat", Field: "duration", Value: Duration{Min: 15, Typical: 15, Max: 15}},
	}}); err != nil {
		t.Fatal(err)
	}
	if r, err = s.Update(ctx, ann, r.ID, r.Version, RecipePatch{Steps: Some([]string{"Heat the oven to 425°F.", "Toast the bread for 5 minutes, then butter it."})}); err != nil {
		t.Fatal(err)
	}
	res, err = s.UpgradeRecipe(ctx, ann, UpgradeRequest{ID: r.ID, Mode: UpgradeApply, Force: true})
	if err != nil {
		t.Fatal(err)
	}
	for _, n := range res.Graph.Graph.Nodes {
		switch n.ID {
		case "toast":
			if n.Equipment == nil || n.Equipment.Value[0].Resource != ResBurner || n.Equipment.ReviewedBy == nil {
				t.Errorf("toast lost its review: %s", dump(n.Equipment))
			}
		case "preheat":
			if n.Duration.Value.Typical == 15 || n.Duration.ReviewedBy != nil {
				t.Errorf("preheat's words changed, but it kept the old review: %s", dump(n.Duration))
			}
		}
	}
}

// A model that was reached but failed (here, too slow) is the request's
// answer for one recipe, as unavailable with what went wrong, not a
// storage failure; it isn't a reason for a job to wait.
func TestUpgradeModelFailed(t *testing.T) {
	failed := &ModelError{Err: errors.New("the model didn't answer within 10m0s")}
	s := upgradeService(t, &fakeGen{err: failed}, &fakeDec{answers: toastAnswers()})
	ann := person(t, s, "Ann")
	r := create(t, s, ann, RecipeInput{Title: "Toast", Ingredients: []string{"2 slices bread"},
		Steps: []string{"Toast the bread for 5 minutes."}})
	_, err := s.UpgradeRecipe(ctx, ann, UpgradeRequest{ID: r.ID})
	if !hasCode(err, CodeUnavailable) || !strings.Contains(err.Error(), "didn't answer within") {
		t.Errorf("got %v", err)
	}
	if errors.Is(err, ErrModelsUnavailable) {
		t.Errorf("a slow model isn't the models being unreachable: %v", err)
	}
}
