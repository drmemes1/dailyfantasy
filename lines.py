import json
world = json.load(open("world.json", encoding="utf-8"))
PLACES = sorted(world["places"])
from content import blocks, missions
treasures = ["Golden Acorn", "River Pearl", "Moon Stone", "Star Shell", "Rainbow Feather", "Crystal Leaf", "Sun Coin", "Cloud Gem", "Ruby Berry", "Silver Key"]
L = {
 "intro": "Welcome to Treasure Road! I'm Juniper, your trail guide. As we drive, we will find treasures. Every treasure comes with a question. Say your answer out loud. Here we go!",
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
json.dump({"lines": L, "questions": Q, "treasures": treasures, "missions": M}, open("data.json", "w"))
print(len(L), "lines", len(Q), "questions", len(M), "missions")
