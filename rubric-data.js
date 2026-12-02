/**
 * Class Expectations Check-In — Rubric Data
 * Transcribed faithfully from "Class Expectations rubric.pdf"
 */

window.RUBRIC_CONFIG = {
  appTitle: "Class Expectations Check-In",
  essentialQuestion: "EQ: How can we work together to earn class rewards?",
  maxScore: 12,
  periods: [1, 2, 3, 4, 5, 6, 7],
  defaultRewardTargetAvg: 9.5,
  levels: [
    {
      code: "HP",
      label: "HP - 4 Points",
      shortLabel: "HP · 4 pts",
      fullName: "Highly Proficient",
      points: 4,
      tone: "hp",
    },
    {
      code: "PR",
      label: "PR - 3 Points",
      shortLabel: "PR · 3 pts",
      fullName: "Proficient",
      points: 3,
      tone: "pr",
    },
    {
      code: "CP",
      label: "CP - 2 Points",
      shortLabel: "CP · 2 pts",
      fullName: "Close to Proficient",
      points: 2,
      tone: "cp",
    },
    {
      code: "DP",
      label: "DP - 1 Point",
      shortLabel: "DP · 1 pt",
      fullName: "Developing Proficiency",
      points: 1,
      tone: "dp",
    },
  ],
  standards: [
    {
      id: "starting",
      number: 1,
      shortTitle: "Starting Class",
      title: '1. “Starting Class” Standard',
      description:
        "Maintain an effective work environment that includes class jobs, personal responsibilities, and class wide goals based around classroom and schoolwide expectations",
      levels: {
        HP: [
          { id: "s1_hp_1", text: "We started class on time, before the bell rang" },
          { id: "s1_hp_2", text: "We got our materials out quickly and efficiently" },
          { id: "s1_hp_3", text: "We listen to instructions without interruption" },
          { id: "s1_hp_4", text: "No one was late." },
        ],
        PR: [
          { id: "s1_pr_1", text: "We started class on time, Quiet and in our seats" },
          { id: "s1_pr_2", text: "We got our materials according to the jobs posted" },
          { id: "s1_pr_3", text: "We listened to instructions without interruptions" },
        ],
        CP: [
          { id: "s1_cp_1", text: "We got started later than we should have" },
          { id: "s1_cp_2", text: "Some people did not do their jobs" },
          { id: "s1_cp_3", text: "We interrupted a few times" },
          { id: "s1_cp_4", text: "Some people were late" },
        ],
        DP: [
          { id: "s1_dp_1", text: "It took us way too long to get settled in." },
          { id: "s1_dp_2", text: "Only a few people did their jobs" },
          { id: "s1_dp_3", text: "We talked a lot during instructions" },
          { id: "s1_dp_4", text: "A lot of late people" },
        ],
      },
    },
    {
      id: "during",
      number: 2,
      shortTitle: "During Class",
      title: '2. “During Class” Standard',
      description:
        "Maintain an effective Work environment by respecting the academic needs of the class as a whole, include noise levels, and time spent on task",
      levels: {
        HP: [
          { id: "s2_hp_1", text: "We maintained proper noise level all of class" },
          { id: "s2_hp_2", text: "We worked solidly the entire class" },
          { id: "s2_hp_3", text: "We helped each other when we were struggling" },
        ],
        PR: [
          { id: "s2_pr_1", text: "We maintained a proper noise level for most of class" },
          { id: "s2_pr_2", text: "We did our best for most of class" },
          { id: "s2_pr_3", text: "We got most of our work done" },
          { id: "s2_pr_4", text: "No one misused the passes" },
        ],
        CP: [
          { id: "s2_cp_1", text: "We maintained proper noise level for 50% of class" },
          { id: "s2_cp_2", text: "We worked hard for half the time" },
          { id: "s2_cp_3", text: "We got half our work done." },
        ],
        DP: [
          { id: "s2_dp_1", text: "We did not or barely maintained noise levels" },
          { id: "s2_dp_2", text: "We didn't get much work done" },
        ],
      },
    },
    {
      id: "end",
      number: 3,
      shortTitle: "End of Class",
      title: '3. “End of Class” Standard',
      description:
        "Maintain an effective work environment by ensuring that all class materials are properly maintained, distributed, and put back at the end of a class session",
      levels: {
        HP: [
          { id: "s3_hp_1", text: "Our materials were put away quickly" },
          { id: "s3_hp_2", text: "Everything was neat and orderly" },
          { id: "s3_hp_3", text: "Chairs pushed in/tables straight" },
          { id: "s3_hp_4", text: "No one lined up at the door" },
          { id: "s3_hp_5", text: "We left the class better than we found it." },
        ],
        PR: [
          { id: "s3_pr_1", text: "Our materials were all away in the proper place at the bell" },
          { id: "s3_pr_2", text: "Our chairs were pushed in" },
          { id: "s3_pr_3", text: "Tables were straight" },
          { id: "s3_pr_4", text: "No one was lined up at the door" },
          { id: "s3_pr_5", text: "No trash on the floor" },
        ],
        CP: [
          { id: "s3_cp_1", text: "Some materials were left out at the bell" },
          { id: "s3_cp_2", text: "Some chairs not pushed in/tables not straight" },
          { id: "s3_cp_3", text: "Some lined up at the door" },
          { id: "s3_cp_4", text: "Trash on the floor" },
        ],
        DP: [
          { id: "s3_dp_1", text: "Many materials left out" },
          { id: "s3_dp_2", text: "Many chairs and tables not pushed in/straight" },
          { id: "s3_dp_3", text: "Many people crowding the door/not doing their jobs" },
          { id: "s3_dp_4", text: "Lots of trash and assignments left behind." },
        ],
      },
    },
  ],
};

/**
 * Generates realistic classroom sample submissions across Periods 1–7 for today
 * so teachers can immediately preview and demo the dashboard.
 */
window.generateSampleSubmissions = function generateSampleSubmissions(todayStr) {
  const now = Date.now();
  const samples = [
    {
      period: 1,
      nickname: "Maya R.",
      eqResponse: "Remind our table group to grab notebooks right when we walk in so we beat the bell.",
      ratings: { starting: "HP", during: "PR", end: "HP" },
      indicators: {
        starting: ["s1_hp_1", "s1_hp_2", "s1_hp_3"],
        during: ["s2_pr_1", "s2_pr_2", "s2_pr_3", "s2_pr_4"],
        end: ["s3_hp_1", "s3_hp_3", "s3_hp_4"],
      },
      offsetMin: 42,
    },
    {
      period: 1,
      nickname: "J.T.",
      eqResponse: "Keep voices at partner level during work time and help people who get stuck.",
      ratings: { starting: "PR", during: "HP", end: "PR" },
      indicators: {
        starting: ["s1_pr_1", "s1_pr_2", "s1_pr_3"],
        during: ["s2_hp_1", "s2_hp_2", "s2_hp_3"],
        end: ["s3_pr_1", "s3_pr_2", "s3_pr_4", "s3_pr_5"],
      },
      offsetMin: 39,
    },
    {
      period: 1,
      nickname: "",
      eqResponse: "Don't line up at the door early and double check for paper scraps under tables.",
      ratings: { starting: "HP", during: "PR", end: "PR" },
      indicators: {
        starting: ["s1_hp_1", "s1_hp_2", "s1_hp_4"],
        during: ["s2_pr_1", "s2_pr_3"],
        end: ["s3_pr_1", "s3_pr_2", "s3_pr_3", "s3_pr_5"],
      },
      offsetMin: 36,
    },
    {
      period: 2,
      nickname: "Devon",
      eqResponse: "Everyone needs to do their posted class job in the last 3 minutes without being asked.",
      ratings: { starting: "CP", during: "PR", end: "CP" },
      indicators: {
        starting: ["s1_cp_1", "s1_cp_2", "s1_cp_3"],
        during: ["s2_pr_1", "s2_pr_2", "s2_pr_4"],
        end: ["s3_cp_1", "s3_cp_2", "s3_cp_3"],
      },
      offsetMin: 31,
    },
    {
      period: 2,
      nickname: "S.K.",
      eqResponse: "Listen the first time instructions are given so we have more time to finish our work.",
      ratings: { starting: "PR", during: "CP", end: "PR" },
      indicators: {
        starting: ["s1_pr_2", "s1_pr_3"],
        during: ["s2_cp_1", "s2_cp_2", "s2_cp_3"],
        end: ["s3_pr_1", "s3_pr_2", "s3_pr_5"],
      },
      offsetMin: 28,
    },
    {
      period: 3,
      nickname: "Eli",
      eqResponse: "We crushed it today! Staying seated until the bell makes cleanup super fast.",
      ratings: { starting: "HP", during: "HP", end: "HP" },
      indicators: {
        starting: ["s1_hp_1", "s1_hp_2", "s1_hp_3", "s1_hp_4"],
        during: ["s2_hp_1", "s2_hp_2", "s2_hp_3"],
        end: ["s3_hp_1", "s3_hp_2", "s3_hp_3", "s3_hp_4", "s3_hp_5"],
      },
      offsetMin: 24,
    },
    {
      period: 3,
      nickname: "Avery P.",
      eqResponse: "Check in with our table partners before asking to leave the room and keep tables neat.",
      ratings: { starting: "HP", during: "HP", end: "PR" },
      indicators: {
        starting: ["s1_hp_1", "s1_hp_2", "s1_hp_3"],
        during: ["s2_hp_1", "s2_hp_2", "s2_hp_3"],
        end: ["s3_pr_1", "s3_pr_2", "s3_pr_3", "s3_pr_4"],
      },
      offsetMin: 20,
    },
    {
      period: 4,
      nickname: "L.M.",
      eqResponse: "Get quiet faster after transitions so we don't lose work time.",
      ratings: { starting: "PR", during: "PR", end: "PR" },
      indicators: {
        starting: ["s1_pr_1", "s1_pr_3"],
        during: ["s2_pr_1", "s2_pr_2", "s2_pr_3"],
        end: ["s3_pr_1", "s3_pr_2", "s3_pr_4", "s3_pr_5"],
      },
      offsetMin: 16,
    },
    {
      period: 5,
      nickname: "Nadia",
      eqResponse: "We got way off task in the middle—tomorrow let's keep side conversations for passing time.",
      ratings: { starting: "CP", during: "DP", end: "CP" },
      indicators: {
        starting: ["s1_cp_1", "s1_cp_3", "s1_cp_4"],
        during: ["s2_dp_1", "s2_dp_2"],
        end: ["s3_cp_1", "s3_cp_3", "s3_cp_4"],
      },
      offsetMin: 12,
    },
    {
      period: 6,
      nickname: "C.H.",
      eqResponse: "Help put away extra supplies even if they aren't ours so we leave the room better.",
      ratings: { starting: "PR", during: "HP", end: "HP" },
      indicators: {
        starting: ["s1_pr_1", "s1_pr_2", "s1_pr_3"],
        during: ["s2_hp_2", "s2_hp_3"],
        end: ["s3_hp_1", "s3_hp_2", "s3_hp_3", "s3_hp_5"],
      },
      offsetMin: 8,
    },
    {
      period: 7,
      nickname: "Sam",
      eqResponse: "Even at the end of the day we can stay focused for the last 10 minutes and push chairs in!",
      ratings: { starting: "PR", during: "PR", end: "HP" },
      indicators: {
        starting: ["s1_pr_1", "s1_pr_2"],
        during: ["s2_pr_1", "s2_pr_2", "s2_pr_3", "s2_pr_4"],
        end: ["s3_hp_1", "s3_hp_3", "s3_hp_4"],
      },
      offsetMin: 4,
    },
  ];

  const ptsMap = { HP: 4, PR: 3, CP: 2, DP: 1 };

  return samples.map((item, idx) => {
    const scores = {
      starting: ptsMap[item.ratings.starting],
      during: ptsMap[item.ratings.during],
      end: ptsMap[item.ratings.end],
    };
    return {
      id: `sample_${todayStr}_${idx + 1}`,
      date: todayStr,
      timestamp: new Date(now - item.offsetMin * 60000).toISOString(),
      period: item.period,
      nickname: item.nickname,
      eqResponse: item.eqResponse,
      ratings: item.ratings,
      scores,
      totalScore: scores.starting + scores.during + scores.end,
      indicators: item.indicators,
      isSample: true,
    };
  });
};
