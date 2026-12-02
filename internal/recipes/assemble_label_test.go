package recipes

import "testing"

// A model that names an item by its label where an id belongs ("serve":
// "French omelette" for the item french-omelette) still means that item:
// it isn't made a second, unmade item with the same label (seen with a
// Claude model drafting through Outpost).
func TestAssembleNamesByLabel(t *testing.T) {
	r := Recipe{Title: "French omelette", Ingredients: []Ingredient{{Raw: "3 eggs"}},
		Steps: []Step{{Text: "Beat the eggs."}, {Text: "Cook and roll the omelette."}}}
	d := StructureDraft{Serve: "French omelette",
		Items: []DraftItem{{ID: "eggs", Kind: "ingredient", Label: "eggs", Line: 1},
			{ID: "beaten-eggs", Kind: "intermediate", Label: "beaten eggs"},
			{ID: "french-omelette", Kind: "final", Label: "French omelette"}},
		Nodes: []DraftNode{
			{ID: "beat", Step: 1, Quote: "Beat the eggs.", Inputs: []string{"eggs"}, Outputs: []string{"Beaten eggs"}},
			{ID: "serve-omelette", Step: 2, Quote: "Cook and roll the omelette.", Inputs: []string{"beaten eggs"}, Outputs: []string{"french-omelette"}},
		}}
	g, _ := assemble(d, r)
	if g.ServeItemID != "french-omelette" || len(g.Items) != 3 {
		t.Fatalf("serve %s, items %s", g.ServeItemID, dump(g.Items))
	}
	if g.Nodes[0].Outputs[0] != "beaten-eggs" || g.Nodes[1].Inputs[0] != "beaten-eggs" {
		t.Errorf("nodes %s", dump(g.Nodes))
	}
}
