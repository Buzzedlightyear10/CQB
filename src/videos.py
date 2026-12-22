# Reference videos on YouTube. Every link here was checked against
# YouTube's own lookup (oEmbed) on 22 Dec 2026: title and channel are as YouTube gives them.
# Add more with the same shape. Check each link before adding it.

def Y(vid, title, channel, note):
    return {"url": "https://www.youtube.com/watch?v=" + vid, "title": title, "channel": channel, "note": note}

def P(pl, title, channel, note):
    return {"url": "https://www.youtube.com/playlist?list=" + pl, "title": title, "channel": channel, "note": note}

# UF PRO series
SIGHT = Y("UWb77D_uxjs", "Sight Picture & Mechanical Offset | Pro's Guide to Rifle Fundamentals", "UF PRO",
          "Sight picture with an optic and why close shots land low.")
RELOAD = Y("7gabHV2Pk14", "Reload Mechanics & Common Malfunctions | Pro's Guide to Rifle Fundamentals", "UF PRO",
           "Reloads and clearing stoppages on the rifle.")
TRANS = Y("JDDWGc_S_To", "Transitions From Rifle to Pistol | Pro's Guide to Rifle Fundamentals", "UF PRO",
          "When to go to the pistol and how to do it fast.")
WING = Y("zIAV3hdXwz0", "Pro's guide to CQB | Wingman cornering & mobility", "UF PRO",
         "Working a corner as a pair.")
SOLO = Y("tam5y2qREkk", "Pro's guide to CQB | Solo CQB & Corner fed rooms", "UF PRO",
         "Reading a corner-fed room from outside.")
DOORS = Y("6EDsIP5M0xA", "Pro's guide to CQB | Doors & Thresholds", "UF PRO",
          "Working a door and the threshold.")
ONEMAN = Y("QSzTqh8ZsEE", "Pro's guide to CQB | One man room clearing", "UF PRO",
           "Why clearing alone is the last resort.")
FLOW = Y("XWiY-aN4HKQ", "Pro's guide to CQB | Weapon flow in compressed environments", "UF PRO",
         "Keeping the weapon working in tight spaces.")
FOOT = Y("8KQQyEpUdAQ", "Pro's Guide to CQB | Footwork makes a difference", "UF PRO",
         "Footwork for moving and shooting indoors.")
JUMP = Y("OwFcPNudUGg", "Pro's guide to CQB | The 90° Jump", "UF PRO",
         "Taking a corner quickly at a right angle.")
ONLINE = Y("1u-BBDJgHWs", "Pro's guide to CQB | The On-Line Rule", "UF PRO",
           "Never step in front of a team-mate's muzzle.")
TEAM_CONCEPT = Y("FynUiJEYBUw", "The Concept of Team CQB | Pro's Guide to Team CQB", "UF PRO",
                 "How a team divides the work in a room.")
HALLS = Y("YlXYjjK6aS8", "Hallways & Intersections | Pro's Guide to Team CQB", "UF PRO",
          "Moving a team down hallways and through T and L junctions.")
TEAM_PL = P("PLOv4gE-dhrTA6JXOaIuRJOWacAI_taHf8", "Pro's Guide to Team CQB (playlist)", "UF PRO",
            "The whole team series in order.")
DYN_PL = P("PLOv4gE-dhrTBBSyCUywWGOxrPl9DuCxmo", "Pro's Guide to Dynamic CQB (playlist)", "UF PRO",
           "Fast dynamic entries in a full series.")

# Flat range
SHOOTERS = Y("_6x1cLByjgw", "Shooter's Corner: \"Sight Alignment and Trigger Control\"", "MCoE Fort Benning",
             "Army marksmanship instructors on sight alignment with the trigger press.")
CLECK = Y("B9VTMzCiZtE", "Shooting Fundamentals | Long-Range Rifle Shooting with Ryan Cleckner", "NSSF—The Firearm Industry Trade Association",
          "A stable position with a clean trigger press: the base of every shot.")
ZERO = Y("5gk0eFHj5F8", "The 25M Zero", "Mr2ndAmendment",
         "Zeroing at 25 m on the standard target.")
DRAW = Y("fBcdQhTOPY8", "Draw or \"The Presentation\": Handgun Tip | Gunsite Academy Firearms Training", "NSSF—The Firearm Industry Trade Association",
         "The pistol draw broken into its steps.")
POSN = Y("p2TI7oH0paw", "Carbine Positional Shooting Drill | First Person Defender Tips", "Gun Talk Media",
         "A drill for prone to kneeling to standing on the rifle.")
MOVE = Y("V_PrZicQshE", "Multiple Target Transition On The Move", "T.REX ARMS",
         "Engaging several targets while moving.")

# Approach, cover and concealment
COVER = Y("PKB1XiTRuFE", "Cover and Concealment - Pistol: Gunsite Academy NOW! Vol. 1", "Crimson Trace",
          "The difference between cover and concealment shown on the range.")
CAMO = Y("XHmlZvH8n0I", "[ BASICS ] Individual Camouflage and Concealment", "ForTheInfantry",
         "Staying unseen on the way in.")

# Other phases
STAIRS = Y("zwnIfygFCbU", "Training: Clearing Stairwells", "RECOILtv",
           "Covering the open angles on a stairwell.")
DARK = Y("D9XsjDb4d0s", "How to CQB in the Dark | Techniques Every Civilian Should Know", "Dirty Civilian",
         "Light discipline when clearing in the dark.")
URBAN = Y("9WN9XLgDvzk", "U.S. Marines Conduct Urban Operations Training | 12th LCT Range 170 Okinawa (2025)", "U.S. Military One",
          "Footage of a unit training in streets and buildings.")
UNDER = Y("DLDqk537X0o", "Reserve Infantry | Going Deeper Underground | British Army", "British Army",
          "A British Army subterranean training exercise.")
CAT_SELF = Y("oPvCyweqzPI", "CAT Self-Application (Looped)", "CoTCCC Committee-on-TCCC",
             "Putting a tourniquet on yourself: the official TCCC demonstration.")
CAT_BUDDY = Y("bcYGl0ApF20", "CAT Buddy Application (Looped)", "CoTCCC Committee-on-TCCC",
              "Putting a tourniquet on a team-mate.")
BANDAGE = Y("hy68xZ773aw", "TCCC: How to apply a pressure bandage.", "MEERCAT Solutions",
            "Applying a pressure bandage step by step.")

VIDEOS = {
    "phase": {
        0: [SHOOTERS, CLECK, SIGHT, RELOAD, TRANS],
        1: [FOOT, FLOW, ONLINE, ONEMAN],
        2: [TEAM_CONCEPT, WING, JUMP, HALLS, TEAM_PL],
        3: [DOORS, SOLO, STAIRS, DARK],
        4: [URBAN, COVER],
        6: [UNDER],
        7: [DYN_PL, CAT_SELF],
        9: [COVER, CAMO],
        10: [CAT_SELF, CAT_BUDDY, BANDAGE],
    },
    "lesson": {
        "0.2": [SHOOTERS, CLECK, SIGHT],
        "0.3": [ZERO],
        "0.4": [RELOAD],
        "0.5": [DRAW, TRANS],
        "0.6": [POSN, MOVE],
        "1.3": [FOOT],
        "1.5": [RELOAD, TRANS],
        "1.6": [SOLO, DOORS],
        "2.1": [WING],
        "2.4": [TEAM_CONCEPT],
        "2.6": [HALLS],
        "2.9": [CAT_BUDDY],
        "3.3": [STAIRS],
        "3.9": [DARK],
        "7.8": [CAT_SELF, CAT_BUDDY, BANDAGE],
        "8.10": [CAT_SELF, CAT_BUDDY, BANDAGE],
        "9.14": [COVER, CAMO],
        "10.2": [ONLINE],
        "10.3": [COVER],
    },
}
