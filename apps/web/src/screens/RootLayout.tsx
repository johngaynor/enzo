import {
  Activity,
  Camera,
  ChartNoAxesGantt,
  Clock,
  ListChecks,
  MessageSquare,
  PageLayout,
  type PageLayoutItem,
  Settings2,
  Target,
  ToastProvider,
} from "@enzo/ui";
import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, type StaticDataRouteOption, useMatches } from "@tanstack/react-router";
import { useLastOpenConversation } from "../api/chat.ts";
import { useReachable } from "../api/connection.ts";
import { isSettingOn, settingQueries } from "../api/settings.ts";
import { UnreachableScreen } from "./UnreachableScreen.tsx";

/** An item whose id a route can name in its `staticData`. */
type NavigationItem = PageLayoutItem & {
  id: NonNullable<StaticDataRouteOption["navigationItem"]>;
};

// A router link marks itself as current on every address below its own. With
// `exact` it does so only on its own, where the layout marks it too.
const exact = { exact: true };

const items: NavigationItem[] = [
  {
    id: "today",
    label: "Today",
    icon: <ListChecks />,
    link: <Link to="/" activeOptions={exact} />,
  },
  {
    id: "goals",
    label: "Goals",
    icon: <Target />,
    link: <Link to="/goals" activeOptions={exact} />,
  },
  {
    id: "timeline",
    label: "Timeline",
    icon: <ChartNoAxesGantt />,
    link: <Link to="/timeline" activeOptions={exact} />,
  },
  {
    id: "work",
    label: "Work",
    icon: <Clock />,
    link: <Link to="/work" activeOptions={exact} />,
  },
  {
    id: "mentals",
    label: "Mentals",
    icon: <Activity />,
    link: <Link to="/mentals" activeOptions={exact} />,
    railOnly: true,
  },
  {
    id: "snapshots",
    label: "Snapshots",
    icon: <Camera />,
    link: <Link to="/snapshots" activeOptions={exact} />,
  },
];

/** The items at the foot. Chat leads to the conversation that was open last. */
function footItems(conversationId: number | undefined): NavigationItem[] {
  return [
    {
      id: "chat",
      label: "Chat",
      icon: <MessageSquare />,
      link: (
        <Link to="/chat/{-$conversationId}" params={{ conversationId }} activeOptions={exact} />
      ),
    },
    {
      id: "settings",
      label: "Settings",
      icon: <Settings2 />,
      link: <Link to="/settings" activeOptions={exact} />,
    },
  ];
}

/**
 * Wraps every screen in the page layout and its navigation, and marks the item
 * that the open route names in its `staticData`. Work is left out while John has
 * turned the Work area off, and Mentals while he has turned that off.
 *
 * While the server can't be reached, the whole page is hidden, navigation
 * included, and the unreachable screen shows in its place, so nothing stale is
 * visible. The screen stays mounted, so a half-typed draft or a failed write is
 * still there afterwards.
 */
export function RootLayout() {
  const reachable = useReachable();
  const lastOpen = useLastOpenConversation();
  // No screen waits for the settings here. Until they are read, each has its default. After a
  // failed read the last answer still counts, as it does for the clock on Today.
  const { data: settings = [] } = useQuery(settingQueries.list());
  const showsWork = isSettingOn(settings, "show-work");
  const showsMentals = isSettingOn(settings, "show-mentals");
  const shownItems = items.filter(
    ({ id }) => (id !== "work" || showsWork) && (id !== "mentals" || showsMentals),
  );
  const current = useMatches({
    select: (matches) =>
      // An address that matches no route can still match a part of one, such as
      // the goal in /goals/12/nowhere. It belongs to no item.
      matches.some((match) => match._notFound)
        ? undefined
        : matches.at(-1)?.staticData.navigationItem,
  });

  return (
    <ToastProvider>
      <div hidden={!reachable}>
        <PageLayout items={shownItems} footItems={footItems(lastOpen)} current={current}>
          <Outlet />
        </PageLayout>
      </div>
      {reachable ? null : <UnreachableScreen />}
    </ToastProvider>
  );
}
