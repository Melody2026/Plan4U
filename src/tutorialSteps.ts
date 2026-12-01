export const TOUR_STORAGE_KEY = "plan4u-tutorial-dismissed";

export const searchTourStart = 10;

export const tourSteps = [
  {
    target: "neighborhood",
    title: "Explore the Constellation",
    description:
      "Explore how courses connect across your degree. Each node represents a course, and the connections show relationships between courses.",
  },
  {
    target: "neighbor",
    title: "Navigate Between Courses",
    description:
      "Click a surrounding course to bring it into the centre and explore its own connections.",
  },
  {
    target: "center",
    title: "View Course Details",
    description:
      "Click the central course to see its credits, prerequisites, and planning actions. Select Compare to queue it, or use Show details for the description, grades, instructors, and requirements.",
  },
  {
    target: "legend",
    title: "Understand Course Colours & Connections",
    description:
      "Hover over a course to reveal its prerequisite and dependent relationships through these coloured arrows.",
    keyItems: [
      ["Green", "Completed courses."],
      ["Yellow", "Planned courses."],
      ["Neutral blue", "Other courses. Open a course to check its prerequisites."],
      ["White outline", "The course at the centre of the map."],
      ["Gold star", "Mandatory courses."],
      ["Cyan arrow", "Points from a prerequisite course toward the course that requires it."],
      ["Dashed orange arrow", "Points toward a course that depends on the highlighted course."],
    ],
  },
  {
    target: "toolbar",
    title: "Navigate the Map",
    description:
      "Zoom in or out, return to previously explored courses, or reset your map view using these controls.",
  },
  {
    target: "global-search",
    title: "Find a Specific Course",
    description:
      "Already have a course in mind? Search by course code or title to locate it directly in the constellation.",
  },
  {
    target: "taken",
    title: "Record Completed Courses",
    description:
      "Add courses you have already completed. Plan4U uses this information to evaluate prerequisites and calculate your degree progress.",
  },
  {
    target: "planned-add",
    title: "Build Your Course Plan",
    description:
      "Use the plus button beside Courses Planned in either view to search for and add several courses at once. You can plan courses even if you still need to meet their prerequisites.",
  },
  {
    target: "progress",
    title: "Track Your Degree Progress",
    description:
      "See how your completed and planned courses contribute toward your degree requirements.",
  },
  {
    target: "search-tab",
    title: "Discover & Compare Courses",
    description:
      "Switch to Search & Compare to discover courses based on your academic interests and degree requirements, and compare courses side by side to make informed decisions.",
  },
  {
    target: "search-filters",
    title: "Search and Filter",
    description:
      "Search by course code, title, or topics that interest you. Use the filters to narrow down courses based on your degree requirements.",
  },
  {
    target: "result",
    title: "Understand Course Information",
    description:
      "Scan the description, historical average, and prerequisite status. Use Show details to read the full description, instructor information, and prerequisite requirements.",
  },
  {
    target: "course-code",
    title: "Explore Course Connections",
    description:
      "Click a course code to explore that course and its connections in the Constellation interface.",
  },
  {
    target: "add-plan",
    title: "Add Courses to Your Plan",
    description:
      "Add interesting courses to your academic plan. Your plan automatically stays synchronized across both interfaces.",
  },
  {
    target: "compare",
    title: "Compare Courses",
    description:
      "Use Compare on a result or in a Constellation course popup to fill a comparison slot. You can also use these selectors. Once you have two courses, open their side-by-side comparison.",
  },
];
