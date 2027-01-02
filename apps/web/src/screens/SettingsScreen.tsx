import {
  AnthropicKeySchema,
  type ChatStatus,
  dayOf,
  dollarsText,
  KEY_RULE,
  MonthlyLimitAmountSchema,
  type OnOffSettingName,
  SetHoursTargetSchema,
} from "@enzo/shared";
import {
  Button,
  Card,
  CardBody,
  CardNote,
  CardStack,
  Checkbox,
  Confirmation,
  Download,
  EmptyState,
  ErrorMessage,
  List,
  ListRow,
  Menu,
  PageHeader,
  Pencil,
  QuickAdd,
  Select,
  SettingCount,
  SettingRow,
  SettingTime,
  SettingValue,
  StatusLabel,
  Tabs,
  type TabsOption,
  TextField,
  Trash2,
} from "@enzo/ui";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, useBlocker } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { backupQueries } from "../api/backups.ts";
import { chatCostQueries } from "../api/chatCost.ts";
import { useChatStatus, useRemoveAnthropicKey, useSaveAnthropicKey } from "../api/chatStatus.ts";
import { useReachable } from "../api/connection.ts";
import { useExportData } from "../api/export.ts";
import { hoursTargetQueries, useSetHoursTarget } from "../api/hoursTarget.ts";
import { HttpError, UnreachableError } from "../api/http.ts";
import {
  chatModel,
  isSettingOn,
  monthlyLimit,
  type SettingToSet,
  settingQueries,
  useSetSetting,
} from "../api/settings.ts";
import { stressContributorQueries } from "../api/stressContributors.ts";
import { workSessionQueries } from "../api/workSessions.ts";
import { dayAndTime } from "../days.ts";
import { currentLook, type Density, type Mode, saveDensity, saveMode } from "../look.ts";
import { useNewDay } from "../useNewDay.ts";
import { useNow } from "../useNow.ts";
import { targetHistoryText } from "../workTime.ts";
import { useAddContributor } from "./useAddContributor.ts";
import { useContributorActions } from "./useContributorActions.tsx";
import { failureLine, whyFailed } from "./writeFailed.ts";

const root = getRouteApi("__root__");

const modes: TabsOption<Mode>[] = [
  { value: "system", label: "System" },
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
];

const densities: TabsOption<Density>[] = [
  { value: "compact", label: "Compact" },
  { value: "comfortable", label: "Comfortable" },
];

const hoursTargetLabel = "Weekly hours target";

/** Why the target wasn't saved, or may not have been. Only while Work is on can John look there. */
function targetFailed(error: Error, isWorkOn: boolean): string {
  if (error instanceof UnreachableError) {
    const look = isWorkOn
      ? "Work shows whether it was saved."
      : "Turn the Work area on to see whether it was saved.";
    return `The server didn't answer when you changed the target. ${look}`;
  }
  const failed = "The target couldn't be saved.";
  // Only the server's own message is a sentence for John.
  return error instanceof HttpError ? `${failed} ${error.message}` : failed;
}

/** Checks the hours as they were typed. Nothing typed is no target. */
function readHours(typed: string) {
  const text = typed.trim();
  return SetHoursTargetSchema.safeParse({ hoursPerWeek: text === "" ? null : Number(text) });
}

const workAreaLabel = "Work area";

/**
 * Whether Enzo shows the Work area, and while it does, the hours to work each week and when they
 * last changed. The server keeps both. The hours are there once this week has been read, and
 * their history once the targets have been. Turning the area off only hides them: what was typed
 * and a save that is on its way stay.
 */
function WorkCard() {
  const { isOn, turn, failures } = useOnOffSetting("show-work");
  const { now, look } = useNow();
  const connection = root.useRouteContext({ select: (context) => context.connection });
  const { data: week } = useQuery(workSessionQueries.week(dayOf(now)));
  const { data: targets } = useQuery(hoursTargetQueries.list());
  // The last target that the server gave, for when a new week begins and can't be read. Without
  // it the field would go, and what was typed with it. It is undefined before the first answer.
  const [lastTarget, setLastTarget] = useState(week?.hoursTarget);
  if (week && week.hoursTarget !== lastTarget) {
    setLastTarget(week.hoursTarget);
  }
  const setHoursTarget = useSetHoursTarget();
  // What was typed and isn't saved yet.
  const [draft, setDraft] = useState<string | null>(null);
  const [isWrong, setIsWrong] = useState(false);
  // The last hours that were sent, until they are saved. Not read from the mutation, since the
  // field can be left before the screen has rendered that it is pending.
  const lastSent = useRef<{ hoursPerWeek: number | null; hasFailed: boolean } | null>(null);
  // How many times the text has changed, and how many of those were before the last send.
  const edits = useRef(0);
  const sentEdits = useRef(0);
  // Whether what was typed could not be saved, once that is known.
  const isUnsaved = useRef(Promise.resolve(false));
  // Whether the last write failed, once that is known.
  const lastSave = useRef(Promise.resolve(false));
  const hasStayed = useRef(false);

  const target = week ? week.hoursTarget : lastTarget;
  const text = draft ?? String(target ?? "");

  const save = (by: "enter" | "leaving") => {
    const hours = readHours(text);
    if (!hours.success) {
      setIsWrong(true);
      isUnsaved.current = Promise.resolve(true);
      return;
    }
    const { hoursPerWeek } = hours.data;
    const isPending = lastSent.current?.hasFailed === false;
    const isLastSent = lastSent.current?.hoursPerWeek === hoursPerWeek;
    if (isPending && isLastSent) {
      // What is typed now is what that save sent, also when something else was typed between.
      sentEdits.current = edits.current;
      isUnsaved.current = lastSave.current;
      return;
    }
    if (!isPending && hoursPerWeek === target) {
      lastSent.current = null;
      isUnsaved.current = Promise.resolve(false);
      setDraft(null);
      setHoursTarget.reset();
      return;
    }
    // Enter tries again, and so does leaving the field once it was typed in again.
    if (by === "leaving" && isLastSent && edits.current === sentEdits.current) {
      return;
    }
    // The server goes by the time, and the week on the screen can be over by now.
    look();
    lastSent.current = { hoursPerWeek, hasFailed: false };
    sentEdits.current = edits.current;
    hasStayed.current = false;
    // Only the callbacks of the last write are called.
    const saving = setHoursTarget.mutateAsync(hours.data, {
      onSuccess: (saved) => {
        lastSent.current = null;
        setLastTarget(saved.hoursPerWeek);
        setDraft((typed) => (typed === text ? null : typed));
      },
      onError: () => {
        lastSent.current = { hoursPerWeek, hasFailed: true };
      },
    });
    lastSave.current = saving.then(
      () => false,
      () => true,
    );
    isUnsaved.current = lastSave.current;
  };

  // Going to another screen saves what was typed and waits for it. When it can't be saved, John
  // stays once, to see why, since that would be gone with the screen. Going again drops it.
  // He also stays when he has typed something else meanwhile. With the area off he can't see the
  // field, so hours that are wrong don't hold him then, only a save that was sent and failed.
  useBlocker({
    shouldBlockFn: async () => {
      const isSent = isOn || readHours(text).success;
      if (isSent) {
        save("leaving");
      }
      // Both are read before the wait: each press made during it is called off, not just the first.
      const hadStayed = hasStayed.current;
      const editsBefore = edits.current;
      const hasFailed = await (isSent ? isUnsaved.current : lastSent.current && lastSave.current);
      if (edits.current !== editsBefore) {
        return true;
      }
      if (!hasFailed || hadStayed) {
        return false;
      }
      hasStayed.current = true;
      return true;
    },
    disabled: draft === null,
  });

  return (
    <Card title="Work">
      <SettingFailures
        failures={
          setHoursTarget.error ? [...failures, targetFailed(setHoursTarget.error, isOn)] : failures
        }
      />
      <SettingRow
        name={workAreaLabel}
        caption="Shows Work in the navigation and the clock on Today."
      >
        <Checkbox
          label={workAreaLabel}
          checked={isOn}
          onCheckedChange={(checked) => {
            // The press leaves the field, but not when the unreachable screen took the focus before.
            if (!checked && draft !== null) {
              save("leaving");
            }
            turn(checked);
          }}
        />
      </SettingRow>
      {isOn && target !== undefined ? (
        <SettingRow
          name={hoursTargetLabel}
          caption="Shown beside the hours worked each week. Leave it empty for no target."
        >
          <TextField
            label={hoursTargetLabel}
            hideLabel
            unit="hours a week"
            inputMode="decimal"
            autoComplete="off"
            value={text}
            onValueChange={(typed) => {
              setDraft(typed);
              setIsWrong(false);
              edits.current += 1;
              hasStayed.current = false;
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.repeat) {
                save("enter");
              }
            }}
            onBlur={() => {
              // The unreachable screen hides the field, which also leaves it. John hasn't then.
              if (connection.isReachable()) {
                save("leaving");
              }
            }}
            error={
              isWrong ? "Enter a number of hours above 0, up to 168, or leave it empty." : undefined
            }
          />
        </SettingRow>
      ) : null}
      {isOn && target !== undefined && targets ? (
        <SettingRow name="Target history" caption="A past week keeps the target it had then.">
          {targetHistoryText(targets, dayOf(now))}
        </SettingRow>
      ) : null}
    </Card>
  );
}

const mentalsLabel = "Mentals";

/**
 * Whether Enzo shows Mentals, and while it does, the stress contributors, each with a menu to
 * rename or remove it, a field to add one, and where its data is kept. The contributors and the field are
 * there while the list can be read. Turning Mentals off only hides them: what was typed and a
 * save that is on its way stay.
 */
function MentalsCard() {
  const { isOn, turn, failures } = useOnOffSetting("show-mentals");
  const list = useQuery(stressContributorQueries.list());
  // After a failed read a query still holds its old answer, so go by its status.
  const contributors = isOn && list.isSuccess ? list.data : undefined;
  const isShown = contributors !== undefined;
  const actions = useContributorActions({ isOn, isShown });
  const { draft, setDraft, add, error, hiddenFailure, adding } = useAddContributor({
    isOn,
    isShown,
    onSend: actions.clearFailures,
  });
  const count = (contributors?.length ?? 0) + (adding === undefined ? 0 : 1);

  return (
    <>
      <Card title="Mentals">
        <SettingFailures
          failures={[...failures, ...(hiddenFailure ? [hiddenFailure] : []), ...actions.failures]}
        />
        <SettingRow
          name={mentalsLabel}
          caption="Shows Mentals in the navigation and its row on Today. Enzo sends no reminders."
        >
          <Checkbox
            label={mentalsLabel}
            checked={isOn}
            onCheckedChange={(checked) => {
              actions.clearFailures();
              turn(checked);
            }}
          />
        </SettingRow>
        {contributors ? (
          <>
            <SettingRow
              name="Stress contributors"
              caption="One list serves both sides. On each check-in, any of them can add to stress or relieve it."
            >
              <SettingCount>{`${count} in the list`}</SettingCount>
            </SettingRow>
            {count > 0 ? (
              <List>
                {contributors.map((contributor) => (
                  <ListRow
                    key={contributor.id}
                    title={contributor.name}
                    after={
                      <Menu
                        label={`Open the menu for ${contributor.name}`}
                        items={[
                          {
                            label: "Rename contributor",
                            icon: <Pencil />,
                            onSelect: () => actions.rename(contributor),
                          },
                          {
                            label: "Remove contributor",
                            destructive: true,
                            onSelect: () => actions.askToRemove(contributor),
                          },
                        ]}
                      />
                    }
                  />
                ))}
                {adding === undefined ? null : <ListRow key="adding" title={adding} />}
              </List>
            ) : (
              <EmptyState>No contributors in the list.</EmptyState>
            )}
            <CardBody>
              <QuickAdd
                label="New contributor"
                placeholder="Add a contributor"
                submitLabel="Add contributor"
                submitVariant="secondary"
                value={draft}
                onValueChange={setDraft}
                onSubmit={add}
                error={error}
                pending={adding !== undefined}
              />
            </CardBody>
          </>
        ) : null}
        {isOn ? (
          <SettingRow
            name="Kept on the Mac Studio"
            caption="Everything in Mentals is never sent to a model."
          >
            <StatusLabel status="not-shared" />
          </SettingRow>
        ) : null}
      </Card>
      {actions.dialogs}
    </>
  );
}

/** A setting that the server keeps as on or off, how to change it, and why that failed. */
function useOnOffSetting(name: OnOffSettingName) {
  const { data: settings } = useSuspenseQuery(settingQueries.list());
  // Why each write since the last press failed. Several can wait, and each may be refused.
  const [failures, setFailures] = useState<string[]>([]);
  const setSetting = useSetSetting({
    onFailed: (error) => {
      const line = failureLine(
        error,
        "changed the setting",
        "The setting couldn't be saved",
        "box",
      );
      setFailures((others) => (others.includes(line) ? others : [...others, line]));
    },
  });

  return {
    isOn: isSettingOn(settings, name),
    turn: (on: boolean) => {
      setFailures([]);
      setSetting.mutate({ name, value: on ? "on" : "off" });
    },
    failures,
  };
}

/** The id of the chat's model, which the server keeps, how to pick another, and why that failed. */
function useModelSetting() {
  const { data: settings } = useSuspenseQuery(settingQueries.list());
  // Why each write since the last pick failed. Several can wait, and each may be refused.
  const [failures, setFailures] = useState<string[]>([]);
  const setSetting = useSetSetting({
    onFailed: (error) => {
      const line = failureLine(error, "changed the model", "The model couldn't be saved", "row");
      setFailures((others) => (others.includes(line) ? others : [...others, line]));
    },
  });

  return {
    picked: chatModel(settings),
    pick: (id: string) => {
      setFailures([]);
      setSetting.mutate({ name: "chat-model", value: id });
    },
    failures,
  };
}

/** Why a setting of a card couldn't be saved, above the card's rows. */
function SettingFailures({ failures }: { failures: string[] }) {
  return failures.length > 0 ? (
    <CardBody>
      {failures.map((line) => (
        <ErrorMessage key={line}>{line}</ErrorMessage>
      ))}
    </CardBody>
  ) : null;
}

const carryOverCountLabel = "Show how many times a task has carried over";

/** Whether Today shows the carry-over count, which the server keeps, and two facts that can't be changed. */
function DaysAndWeeksCard() {
  const { isOn, turn, failures } = useOnOffSetting("show-carry-over-count");

  return (
    <Card title="Days and weeks">
      <SettingFailures failures={failures} />
      <SettingRow name={carryOverCountLabel} caption="A small plain number beside the task.">
        <Checkbox label={carryOverCountLabel} checked={isOn} onCheckedChange={turn} />
      </SettingRow>
      <SettingRow name="Week starts on" caption="Weekly snapshots run from this day.">
        Monday
      </SettingRow>
      <SettingRow name="A day stays open until" caption="After this time the day before is frozen.">
        12:00 the next day
      </SettingRow>
    </Card>
  );
}

/** The ids of the models as part of a sentence, such as "a, b and c", or `undefined` for none. */
function modelList(models: readonly string[]): string | undefined {
  const last = models.at(-1);
  const others = models.slice(0, -1);
  return others.length > 0 ? `${others.join(", ")} and ${last}` : last;
}

/** What the cost is made from, and what it leaves out. */
function costCaption(unpricedModels: readonly string[]): string {
  const caption =
    "Worked out from the tokens used. An answer that was stopped or failed may be missing.";
  const models = modelList(unpricedModels);
  return models === undefined
    ? caption
    : `${caption} Calls to ${models} aren't counted, since Enzo has no price for them.`;
}

/** What the limit does, and what it can't stop. */
function limitCaption(unpricedModels: readonly string[]): string {
  const caption = "The chat stops once this month's cost reaches it. Leave it empty for no limit.";
  const models = modelList(unpricedModels);
  return models === undefined
    ? caption
    : `${caption} Calls to ${models} have no price, so the limit can't stop them.`;
}

const monthlyLimitLabel = "Monthly limit";

/** The limit as it was typed, in the form that it is saved in. Nothing typed is no limit. */
function readLimit(typed: string): string | undefined {
  const text = typed.trim();
  return text === "" ? "off" : MonthlyLimitAmountSchema.safeParse(text).data;
}

const useAiLabel = "Use the AI";

const keyLabel = "Anthropic key";

const modelLabel = "Model";

/** Which model answers, and what is sent where. */
function modelNote({ displayName, provider, runsOnThisMac }: ChatStatus): string {
  if (runsOnThisMac) {
    return `${displayName}, on this Mac. Nothing is sent anywhere.`;
  }
  return provider === null
    ? "No model is set up, so answers are scripted and nothing is sent."
    : `${displayName}, at ${provider}. Your question, the conversation and what Enzo looked up are sent there.`;
}

/** Which of the models to pick from need a key. */
function modelCaption({ models }: ChatStatus): string {
  return models.some(({ runsOnThisMac }) => runsOnThisMac)
    ? "Claude answers when a key is set. A model on this Mac needs none."
    : "Answers the chat when a key is set.";
}

/** Where the key is or will be kept, or that what is there is no use. */
function keyCaption({ keyState, keyFile }: ChatStatus): string {
  if (keyState === "present") {
    return `Kept in ${keyFile}.`;
  }
  return keyState === "missing"
    ? `Saved to ${keyFile} on the Mac Studio.`
    : `The file ${keyFile} can't be used. Save a key to replace it.`;
}

/** A key that was typed, and whether it is saved, once that is known. */
type KeySave = { key: string; isSaved: Promise<boolean> };

/**
 * A new key as it is typed, how to save it, how to remove the one that is saved, and why either
 * failed. A key is never read back.
 */
function useKey() {
  const saveKey = useSaveAnthropicKey();
  const removeKey = useRemoveAnthropicKey();
  // Whether a removal is on its way. Not read from the mutation, since John can leave before the
  // screen has rendered that it is pending.
  const [isRemoving, setIsRemoving] = useState(false);
  // One waits for the other, so that the row shows what the last press did.
  const isBusy = saveKey.isPending || isRemoving;
  const [typed, setTyped] = useState("");
  // What the field says about what was typed: that it can't be a key, or why John stayed.
  const [error, setError] = useState<string>();
  // What is typed now, and whether it is saved, once that is known. Nothing typed needs no save.
  const newest = useRef<KeySave>({ key: "", isSaved: Promise.resolve(true) });
  const lastSent = useRef<KeySave | null>(null);
  // The keys that may be in the file: the last one that was saved here, and each one sent since
  // that got no answer. A removal empties it.
  const maybeInFile = useRef(new Set<string>());
  // Whether the last removal, if any since the last save, worked, once that is known.
  const isRemoved = useRef(Promise.resolve(true));
  const hasStayed = useRef(false);

  // Going to another screen never saves the key, but waits for a save or a removal that is on its
  // way. When the key isn't saved, or may not be, or couldn't be removed, John stays once, to see
  // that, since it would be gone with the screen. Going again leaves it so.
  useBlocker({
    shouldBlockFn: async () => {
      // Read before the wait: each press made during it is called off, not just the first.
      const hadStayed = hasStayed.current;
      const asked = newest.current;
      // First, since what is typed may be in the file until then.
      const hasRemoved = await isRemoved.current;
      await asked.isSaved;
      // What was typed meanwhile counts as well, and he hasn't been told about that yet.
      const { key, isSaved } = newest.current;
      const hasChanged = asked !== newest.current;
      const hasSaved = await isSaved;
      if ((hasRemoved && hasSaved) || (hadStayed && !hasChanged)) {
        return false;
      }
      hasStayed.current = true;
      // Why a removal failed stands in the card.
      if (!hasSaved) {
        setError(
          maybeInFile.current.has(key)
            ? "This key may not be saved. Save it again, or leave again to go on without checking."
            : "This key isn't saved. Save it, or leave again to drop it.",
        );
      }
      return true;
    },
    disabled: typed.trim() === "" && !isRemoving,
  });

  return {
    typed,
    error,
    isBusy,
    type: (text: string) => {
      setTyped(text);
      setError(undefined);
      const key = text.trim();
      // Typed again as it was sent, it is as saved as that save makes it.
      newest.current =
        lastSent.current?.key === key
          ? lastSent.current
          : { key, isSaved: Promise.resolve(key === "") };
      hasStayed.current = false;
    },
    save: () => {
      if (isBusy) {
        return;
      }
      const checked = AnthropicKeySchema.safeParse(typed.trim());
      if (!checked.success) {
        setError(KEY_RULE);
        return;
      }
      const key = checked.data;
      setError(undefined);
      hasStayed.current = false;
      removeKey.reset();
      isRemoved.current = Promise.resolve(true);
      const saving = saveKey.mutateAsync(
        { key },
        // Another key that was typed while it was on its way stays.
        { onSuccess: () => setTyped((now) => (now.trim() === key ? "" : now)) },
      );
      const isSaved = saving.then(
        () => {
          maybeInFile.current = new Set([key]);
          return true;
        },
        (failure) => {
          if (failure instanceof UnreachableError) {
            maybeInFile.current.add(key);
          }
          return false;
        },
      );
      lastSent.current = { key, isSaved };
      newest.current = lastSent.current;
    },
    /** What is typed stays, and isn't saved any more, whatever became of it before. */
    remove: () => {
      if (isBusy) {
        return;
      }
      setError(undefined);
      hasStayed.current = false;
      lastSent.current = null;
      const key = typed.trim();
      newest.current = { key, isSaved: Promise.resolve(key === "") };
      saveKey.reset();
      setIsRemoving(true);
      isRemoved.current = removeKey
        .mutateAsync()
        .then(
          () => {
            maybeInFile.current.clear();
            return true;
          },
          // `failures` says why, and the key may still be there.
          () => false,
        )
        .finally(() => setIsRemoving(false));
    },
    failures: [
      ...(saveKey.error
        ? [
            whyFailed(
              saveKey.error,
              "The server didn't answer when you saved the key, so it may not be saved. Save it again.",
            ),
          ]
        : []),
      ...(removeKey.error
        ? [
            whyFailed(
              removeKey.error,
              "The server didn't answer when you removed the key. Its row shows whether it is still set.",
            ),
          ]
        : []),
    ],
  };
}

/**
 * Which model answers in Chat and where questions are sent, whether the chat may send anything to
 * a model, which the server keeps, whether there is a key, a field to save one and a button to remove
 * it, which model to use, what the chat has cost this month, and how much it may cost. The
 * cost's row is there while the cost can be read.
 */
function AiCard() {
  const status = useChatStatus();
  const key = useKey();
  const [isRemoving, setIsRemoving] = useState(false);
  const reachable = useReachable();
  const model = useModelSetting();
  const { isOn, turn, failures } = useOnOffSetting("use-ai");
  const { now } = useNow();
  const connection = root.useRouteContext({ select: (context) => context.connection });
  const cost = useQuery(chatCostQueries.thisMonth());
  // The server goes by the month it is asked in, which can begin while the screen is open.
  useNewDay(now, () => {
    void cost.refetch();
  });
  const { data: settings } = useSuspenseQuery(settingQueries.list());
  const limit = monthlyLimit(settings);
  // What was typed and isn't saved yet.
  const [draft, setDraft] = useState<string | null>(null);
  const [isWrong, setIsWrong] = useState(false);
  // The last write, until it is answered. Not read from the mutation or the cache, since the
  // field can be left before either shows it.
  const lastSent = useRef<SettingToSet | null>(null);
  // Why each write of the limit since the last one that was sent failed. Several can wait.
  const [limitFailures, setLimitFailures] = useState<string[]>([]);
  const setSetting = useSetSetting({
    onFailed: (error, input) => {
      if (lastSent.current === input) {
        lastSent.current = null;
      }
      if (error instanceof UnreachableError) {
        // The line says that the field shows what is saved, so what was typed goes.
        setDraft(null);
        setIsWrong(false);
      }
      const line = failureLine(error, "changed the limit", "The limit couldn't be saved", "field");
      setLimitFailures((others) => (others.includes(line) ? others : [...others, line]));
    },
  });

  const text = draft ?? (limit === "off" ? "" : limit);

  const save = () => {
    const value = readLimit(text);
    if (value === undefined) {
      setIsWrong(true);
      return;
    }
    if (lastSent.current?.value === value) {
      return;
    }
    setLimitFailures([]);
    if (!lastSent.current && value === limit) {
      setDraft(null);
      return;
    }
    const input: SettingToSet = { name: "ai-monthly-limit", value };
    lastSent.current = input;
    setSetting.mutate(input, {
      // Only called for the last write.
      onSuccess: () => {
        lastSent.current = null;
        setDraft((typed) => (typed === text ? null : typed));
      },
    });
  };

  // After a failed read a query still holds its old answer, so go by its status.
  const costRead = cost.isSuccess ? cost.data : undefined;

  return (
    <>
      <Card title="AI">
        <CardBody>
          <CardNote>{modelNote(status)}</CardNote>
        </CardBody>
        <SettingFailures
          failures={[...failures, ...key.failures, ...model.failures, ...limitFailures]}
        />
        <SettingRow
          name={useAiLabel}
          caption="When it is off, nothing is sent to a model and the Chat screen can't be used."
        >
          <Checkbox label={useAiLabel} checked={isOn} onCheckedChange={turn} />
        </SettingRow>
        <SettingRow name={keyLabel} caption={keyCaption(status)}>
          <SettingValue>{status.keyState === "present" ? "Set" : "Not set"}</SettingValue>
          <TextField
            label={keyLabel}
            hideLabel
            type="password"
            autoComplete="off"
            value={key.typed}
            onValueChange={key.type}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.repeat) {
                key.save();
              }
            }}
            error={key.error}
          />
          <Button disabled={key.isBusy} onClick={key.save}>
            Save key
          </Button>
          {status.keyState === "present" ? (
            <Button variant="destructive" disabled={key.isBusy} onClick={() => setIsRemoving(true)}>
              <Trash2 />
              Remove key
            </Button>
          ) : null}
        </SettingRow>
        <SettingRow name={modelLabel} caption={modelCaption(status)}>
          <Select
            label={modelLabel}
            hideLabel
            options={status.models.map(({ id, name, runsOnThisMac }) => ({
              value: id,
              label: runsOnThisMac ? `${name}, on this Mac` : name,
            }))}
            value={model.picked}
            onValueChange={model.pick}
          />
        </SettingRow>
        {costRead ? (
          <SettingRow name="Cost this month" caption={costCaption(costRead.unpricedModels)}>
            {dollarsText(costRead.dollars)}
          </SettingRow>
        ) : null}
        <SettingRow
          name={monthlyLimitLabel}
          caption={limitCaption(costRead ? costRead.unpricedModels : [])}
        >
          <TextField
            label={monthlyLimitLabel}
            hideLabel
            unit="dollars a month"
            inputMode="decimal"
            autoComplete="off"
            value={text}
            onValueChange={(typed) => {
              setDraft(typed);
              setIsWrong(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.repeat) {
                save();
              }
            }}
            onBlur={() => {
              // The unreachable screen hides the field, which also leaves it. John hasn't then.
              if (connection.isReachable()) {
                save();
              }
            }}
            error={
              isWrong
                ? "Enter an amount above 0 with at most two decimals, or leave it empty."
                : undefined
            }
          />
        </SettingRow>
      </Card>
      <Confirmation
        // It shows over the whole page, so it makes way for the unreachable screen.
        open={isRemoving && reachable}
        onOpenChange={setIsRemoving}
        title="Remove the Anthropic key?"
        confirmLabel="Remove key"
        onConfirm={key.remove}
      >
        The key's file will be deleted, and the chat plays a scripted answer until you save another
        key.
      </Confirmation>
    </>
  );
}

/** Why nothing was downloaded. */
function exportFailed(error: Error): string {
  if (error instanceof UnreachableError) {
    return "The server didn't answer, so nothing was downloaded.";
  }
  const failed = "The export couldn't be made.";
  // Only the server's own message is a sentence for John.
  return error instanceof HttpError ? `${failed} ${error.message}` : failed;
}

/**
 * What John can set, and how his data is. The look is this device's own, and
 * other settings are saved on the server.
 */
export function SettingsScreen() {
  const [look, setLook] = useState(currentLook);

  return (
    <>
      <PageHeader eyebrow="Enzo version 1" title="Settings" />
      <CardStack>
        <WorkCard />
        <MentalsCard />
        <Card title="Look">
          <SettingRow name="Mode" caption="Dark, light, or whatever this device is set to.">
            <Tabs
              label="Mode"
              options={modes}
              value={look.mode}
              onValueChange={(mode) => {
                saveMode(mode);
                setLook(currentLook());
              }}
            />
          </SettingRow>
          <SettingRow
            name="Density"
            caption="Compact fits more rows. Touch targets stay 44px on a phone either way."
          >
            <Tabs
              label="Density"
              options={densities}
              value={look.density}
              onValueChange={(density) => {
                saveDensity(density);
                setLook(currentLook());
              }}
            />
          </SettingRow>
        </Card>
        <DaysAndWeeksCard />
        <AiCard />
        <DataCard />
      </CardStack>
    </>
  );
}

/** John's data to take out, that it is safe, and that this device reaches it. */
function DataCard() {
  const { now } = useNow();
  const { lastBackupAt } = useSuspenseQuery(backupQueries.last()).data;
  const exportData = useExportData();

  return (
    <Card title="Data">
      {exportData.error ? (
        <CardBody>
          <ErrorMessage>{exportFailed(exportData.error)}</ErrorMessage>
        </CardBody>
      ) : null}
      <SettingRow name="Export" caption="Everything in Enzo as one JSON file.">
        <Button disabled={exportData.isPending} onClick={() => exportData.mutate()}>
          <Download />
          Export data
        </Button>
      </SettingRow>
      <SettingRow
        name="Backups"
        caption="Saved on the Mac Studio each night. The last 30 are kept."
      >
        {lastBackupAt === null ? (
          "– No backup made yet"
        ) : (
          <SettingTime>
            {`Last backup ${dayAndTime(new Date(lastBackupAt), dayOf(now))}`}
          </SettingTime>
        )}
      </SettingRow>
      <SettingRow name="Connection" caption="This device reaches Enzo on the Mac Studio.">
        {/* It goes by the last request: when one gets no answer, `RootLayout` hides the screen. */}
        <StatusLabel status="connected" />
      </SettingRow>
    </Card>
  );
}
