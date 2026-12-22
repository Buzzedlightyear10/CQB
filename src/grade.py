# Annex H: intelligence grading tool. Source and information use the NATO Admiralty Code (AJP-2.1, STANAG 2511).
# Each option carries the awareness level it allows (1 = complete ... 4 = none). The overall level is the weakest.

GRADE = {
 "intro": "Grade a report with the NATO system, then add how current, complete and relevant it is. The tool gives the grade, the level of situational awareness it supports and what that means for the operation.",
 "note": "The overall level is set by the weakest answer, because one big gap can undo everything else. This is a training aid: the commander's judgement and your unit's SOPs decide.",
 "params": [
  {"id": "rel", "name": "Reliability of the source", "q": "Who gave us this and how often have they been right?",
   "opts": [["A", "Completely reliable", 1], ["B", "Usually reliable", 1], ["C", "Fairly reliable", 2], ["D", "Not usually reliable", 3], ["E", "Unreliable", 4], ["F", "Cannot be judged", 3]]},
  {"id": "cred", "name": "Credibility of the information", "q": "Accuracy and corroboration: is it confirmed and logical?",
   "opts": [["1", "Confirmed by other sources", 1], ["2", "Probably true", 2], ["3", "Possibly true", 2], ["4", "Doubtful", 3], ["5", "Improbable", 4], ["6", "Cannot be judged", 3]]},
  {"id": "cur", "name": "Currency", "q": "How recent is it?",
   "opts": [["live", "Live, or within hours", 1], ["day", "Within the last day", 2], ["days", "A few days old", 3], ["old", "Weeks old or unknown", 4]]},
  {"id": "comp", "name": "Completeness", "q": "Layout, enemy, numbers, weapons, civilians: how much do we know?",
   "opts": [["full", "Nearly all of it", 1], ["most", "Most, with some gaps", 2], ["gaps", "Major gaps", 3], ["none", "Almost nothing", 4]]},
  {"id": "relv", "name": "Relevance", "q": "Is it about this target, at this time?",
   "opts": [["direct", "Directly about this target and time", 1], ["mostly", "Mostly applies", 2], ["general", "General or indirect", 3], ["no", "Does not really apply", 4]]}
 ],
 "levels": [
  {"name": "SA-1: complete awareness",
   "what": "Comprehensive, confirmed and current. The situation is known with a high degree of certainty and few gaps.",
   "plan": ["A detailed deliberate plan is possible", "Rehearse on a model or full-size layout of the target", "Normal reserve, normal contingencies", "Keep watching: confirm nothing has changed right up to H-hour"],
   "exec": ["Run the plan, with reports at each control point", "Treat anything unexpected as a sign the picture is changing", "Re-grade quickly if new information arrives"]},
  {"name": "SA-2: partial awareness",
   "what": "Credible but incomplete. Some parts of the situation are unknown, with a moderate degree of uncertainty.",
   "plan": ["Target the gaps: recce, drones, sources and observation before H-hour", "Plan for the likely unknowns, with a second way in", "A bigger reserve, rehearsed contingencies", "Clear triggers to change or stop"],
   "exec": ["Look before entering where you can: drones, dogs, mirrors", "Slower, more deliberate clearance in unknown areas", "Report and re-grade at each control point"]},
  {"name": "SA-3: limited awareness",
   "what": "Fragmented, outdated or unconfirmed. There are significant gaps and a high degree of uncertainty.",
   "plan": ["If time allows, do not go yet: raise the level first", "If you must go, keep the plan simple and flexible", "Strongest team, largest reserve, several entry options", "Strict abort and change triggers, decided in advance"],
   "exec": ["Establish and hold a strong foothold before going deeper", "Clear slowly, room by room, with constant reports", "Commander forward to decide quickly as the picture forms"]},
  {"name": "SA-4: no awareness",
   "what": "No credible or actionable intelligence. The situation is largely unknown, with the maximum degree of uncertainty.",
   "plan": ["Do not commit a deliberate assault on this picture", "Gather information: observation, drones, sources, technical means", "Only an emergency assault to save life justifies going now", "If you go: simplest plan, maximum reserve, every contingency"],
   "exec": ["Treat every space as occupied and every person as unknown", "Build the picture as you go and report everything", "Be ready to stop, hold or withdraw"]}
 ]
}
