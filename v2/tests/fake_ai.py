#!/usr/bin/env python3
"""Stands in for an AI CLI in the tests: prints a JSON envelope the way a real one would (answer text inside,
wrapped in a markdown fence). Called as: fake_ai.py <prompt> [image ...]"""
import json, os, sys

prompt = sys.argv[1] if len(sys.argv) > 1 else ""
images = [a for a in sys.argv[2:] if a]
image = images[0] if images else ""
if image:
    for im in images:
        assert os.path.exists(im), "every image file should be in the scratch folder"
        assert im in prompt, "every image file should be named in the prompt"
    answer = {"title": "Grandma's chili" if len(images) == 1 else f"Chili from {len(images)} pictures", "servings": "6", "ingredients": [
        {"name": "Ground beef", "amount": "1 lb", "section": "Meat & seafood", "staple": False, "match": ""},
        {"name": "Kidney beans", "amount": "2 cans", "section": "Canned & jarred", "staple": False, "match": ""},
        {"name": "Chili powder", "amount": "2 tbsp", "section": "Spices & seasonings", "staple": True, "match": ""},
        {"name": "Yellow onion", "amount": "1", "section": "Produce", "staple": False, "match": ""}]}
else:
    answer = {"title": "Pancakes", "servings": "4", "ingredients": [
        {"name": "All-purpose flour", "amount": "2 cups", "section": "Baking", "staple": True, "match": ""},
        {"name": "Whole milk", "amount": "1 1/2 cups", "section": "Dairy & eggs", "staple": False, "match": "Milk"},
        {"name": "egg", "amount": "2", "section": "Dairy & eggs", "staple": False, "match": ""},
        {"name": "Scallions", "amount": "1 bunch", "section": "Nonsense aisle", "staple": False, "match": ""},
        {"name": "Water", "amount": "1 cup", "section": "Other", "staple": True, "match": ""}]}
print(json.dumps({"type": "result", "is_error": False, "result": "Here you go:\n```json\n" + json.dumps(answer, indent=1) + "\n```\n"}))
