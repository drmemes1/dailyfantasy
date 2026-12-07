import json
world = json.load(open("world.json", encoding="utf-8"))
PLACES = sorted(world["places"])
from content import blocks, missions
treasures = ["Golden Acorn", "River Pearl", "Moon Stone", "Star Shell", "Rainbow Feather", "Crystal Leaf", "Sun Coin", "Cloud Gem", "Ruby Berry", "Silver Key"]
L = {
 "intro": "Welcome to Groo! I'm Juniper, your trail guide. As we drive, we will find treasures. Every treasure comes with a question. Say your answer out loud. Here we go!",
 "found1": "Treasure ahead! Here is your question.",
 "found2": "Ooh, I see a treasure! Listen carefully.",
 "heard1": "Good thinking! The answer is.",
 "heard2": "I heard you! Let's see. The answer is.",
 "time1": "Time's up! The answer is.",
 "time2": "Here comes the answer.",
 "mile": "Wow, five treasures! You are a super explorer.",
 "calm": "That was a smooth, calm ride. A calm driving star for the driver!",
 "kind": "That was kind! You earned a kindness heart.",
 "kindlater": "That's okay. We can try again later.",
}
Q, count = [], {"e": 0, "b": 0}
for i, b in enumerate(blocks("trivia.txt")):
    tier = {"little": "e", "big": "b"}.get(b.get("ages", "").lower())
    if not tier or not all(b.get(k) for k in ("ask", "answer", "say")):
        raise SystemExit(f"trivia.txt: question {i+1} needs ages (little or big), ask, answer and say")
    place = b.get("place", "").lower()
    if place and place not in PLACES:
        raise SystemExit(f"trivia.txt: question {i+1} has place '{place}'. Use one of: {', '.join(PLACES)}")
    count[tier] += 1
    qid = f"{tier}{count[tier]}"
    L[qid + "q"] = b["ask"]; L[qid + "a"] = b["say"]
    q = {"id": qid, "tier": tier, "q": b["ask"], "a": b["answer"], "s": b["say"]}
    if place:
        q["place"] = place
    Q.append(q)
M = missions()
for i, m in enumerate(M):
    L[f"k{i+1}"] = "Kindness mission! " + m
for p, info in world["places"].items():
    L[f"p_{p}"] = info["say"]
for i, t in enumerate(treasures):
    L[f"t{i+1}"] = f"You found the {t}!"
# Ask Groo: fixed answers to the starter questions, tapped only while parked.
ICONS = {"sky", "bridge", "water", "road", "joke", "river"}
A = []
for i, b in enumerate(blocks("ask.txt")):
    if not b.get("id", "").isalpha() or b.get("icon") not in ICONS or not b.get("ask"):
        raise SystemExit(f"ask.txt: question {i+1} needs id (letters only), icon ({', '.join(sorted(ICONS))}) and ask")
    says = [b[k] for k in ("say", "say2", "say3", "say4") if b.get(k)]
    if b["icon"] != "road" and not says:
        raise SystemExit(f"ask.txt: question {i+1} needs a say line")
    for j, t in enumerate(says):
        L[f"ask_{b['id']}{j+1}"] = t
    A.append({"id": b["id"], "icon": b["icon"], "ask": b["ask"], "says": says})
# How far this trip has gone, rounded, as whole sentences so they sound natural.
FAR = list(range(1, 21)) + list(range(25, 101, 5))
L["far_0"] = "We have only just started! We have gone less than one mile so far."
for n in FAR:
    L[f"far_{n}"] = f"We have driven about {n} mile{'s' if n > 1 else ''} so far. What great explorers!"
L["far_more"] = "We have driven more than one hundred miles! What a big adventure."
json.dump({"lines": L, "questions": Q, "treasures": treasures, "missions": M, "ask": A, "far": FAR}, open("data.json", "w"))
print(len(L), "lines", len(Q), "questions", len(M), "missions", len(A), "ask")
