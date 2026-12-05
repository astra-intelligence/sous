package recipes

import "testing"

// A draft that serves something no node makes (a description of the dish)
// serves the one thing the steps finish with instead, and the made-up item
// is dropped (seen with Claude: "Lemon almond butter cake with whipped
// cream on the side" while present-cake makes lemon-almond-butter-cake).
func TestAssembleServesTheFinishedDish(t *testing.T) {
	r := Recipe{Title: "Cake", Ingredients: []Ingredient{{Raw: "1 cake batter"}},
		Steps: []Step{{Text: "Bake the batter."}, {Text: "Serve with cream."}}}
	d := StructureDraft{Serve: "Lemon almond butter cake with whipped cream on the side",
		Items: []DraftItem{{ID: "batter", Kind: "ingredient", Label: "batter", Line: 1},
			{ID: "baked-cake", Kind: "intermediate", Label: "baked cake"},
			{ID: "cake-to-serve", Kind: "intermediate", Label: "Lemon-Almond Butter Cake"}},
		Nodes: []DraftNode{
			{ID: "bake", Step: 1, Quote: "Bake the batter.", Inputs: []string{"batter"}, Outputs: []string{"baked-cake"}},
			{ID: "present-cake", Step: 2, Quote: "Serve with cream.", Inputs: []string{"baked-cake"}, Outputs: []string{"cake-to-serve"}},
		}}
	g, _ := assemble(d, r)
	if g.ServeItemID != "cake-to-serve" || len(g.Items) != 3 {
		t.Fatalf("serve %s, items %s", g.ServeItemID, dump(g.Items))
	}
	if g.Items[2].Kind != "final" {
		t.Errorf("items %s", dump(g.Items))
	}
}

// One that serves an item a later step still uses serves what that step
// makes, and the item it named goes back to being an intermediate.
func TestAssembleServesNotAnInput(t *testing.T) {
	r := Recipe{Title: "Roasted potatoes", Ingredients: []Ingredient{{Raw: "1 lb potatoes"}},
		Steps: []Step{{Text: "Roast the potatoes."}, {Text: "Serve hot."}}}
	d := StructureDraft{Serve: "roasted-potatoes",
		Items: []DraftItem{{ID: "potatoes", Kind: "ingredient", Label: "potatoes", Line: 1},
			{ID: "roasted-potatoes", Kind: "final", Label: "roasted potatoes"},
			{ID: "plated", Kind: "intermediate", Label: "Roasted potatoes, hot"}},
		Nodes: []DraftNode{
			{ID: "roast", Step: 1, Quote: "Roast the potatoes.", Inputs: []string{"potatoes"}, Outputs: []string{"roasted-potatoes"}},
			{ID: "serve", Step: 2, Quote: "Serve hot.", Inputs: []string{"roasted-potatoes"}, Outputs: []string{"plated"}},
		}}
	g, _ := assemble(d, r)
	if g.ServeItemID != "plated" || g.Items[1].Kind != "intermediate" || g.Items[2].Kind != "final" {
		t.Fatalf("serve %s, items %s", g.ServeItemID, dump(g.Items))
	}
}

// A draft with two loose ends is left as it was, for the checks to report.
func TestAssembleServeAmbiguousLeftAlone(t *testing.T) {
	r := Recipe{Title: "Two", Ingredients: []Ingredient{{Raw: "x"}}, Steps: []Step{{Text: "Make a."}, {Text: "Make b."}}}
	d := StructureDraft{Serve: "the dish",
		Items: []DraftItem{{ID: "x", Kind: "ingredient", Label: "x", Line: 1}, {ID: "a", Label: "a"}, {ID: "b", Label: "b"}},
		Nodes: []DraftNode{
			{ID: "make-a", Step: 1, Quote: "Make a.", Inputs: []string{"x"}, Outputs: []string{"a"}},
			{ID: "make-b", Step: 2, Quote: "Make b.", Inputs: []string{"x"}, Outputs: []string{"b"}},
		}}
	g, _ := assemble(d, r)
	if g.ServeItemID != "the-dish" {
		t.Fatalf("serve %s", g.ServeItemID)
	}
}
