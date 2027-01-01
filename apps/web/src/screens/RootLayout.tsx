import {
  Camera,
  ChartNoAxesGantt,
  ListChecks,
  PageLayout,
  type PageLayoutItem,
  Settings2,
  Target,
} from "@enzo/ui";
import {
  getRouteApi,
  Link,
  Outlet,
  type StaticDataRouteOption,
  useMatches,
} from "@tanstack/react-router";
import { useSyncExternalStore } from "react";
import { UnreachableScreen } from "./UnreachableScreen.tsx";

const root = getRouteApi("__root__");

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
    id: "snapshots",
    label: "Snapshots",
    icon: <Camera />,
    link: <Link to="/snapshots" activeOptions={exact} />,
  },
];

const footItems: NavigationItem[] = [
  {
    id: "settings",
    label: "Settings",
    icon: <Settings2 />,
    link: <Link to="/settings" activeOptions={exact} />,
  },
];

/**
 * Wraps every screen in the page layout and its navigation, and marks the item
 * that the open route names in its `staticData`.
 *
 * While the server can't be reached, the whole page is hidden, navigation
 * included, and the unreachable screen shows in its place, so nothing stale is
 * visible. The screen stays mounted, so a half-typed draft or a failed write is
 * still there afterwards.
 */
export function RootLayout() {
  const connection = root.useRouteContext({ select: (context) => context.connection });
  const reachable = useSyncExternalStore(connection.subscribe, connection.isReachable);
  const current = useMatches({
    select: (matches) =>
      // An address that matches no route can still match a part of one, such as
      // the goal in /goals/12/nowhere. It belongs to no item.
      matches.some((match) => match._notFound)
        ? undefined
        : matches.at(-1)?.staticData.navigationItem,
  });

  return (
    <>
      <div hidden={!reachable}>
        <PageLayout items={items} footItems={footItems} current={current}>
          <Outlet />
        </PageLayout>
      </div>
      {reachable ? null : <UnreachableScreen />}
    </>
  );
}
