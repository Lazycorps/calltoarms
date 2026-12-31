<script setup lang="ts">
import { dayIn } from "#shared/utils/time";
/** Dates d'une session ("2026-07-14T21:00", fuseau du joueur) : on touche des jours, puis on ajuste l'heure */
const model = defineModel<string[]>({ required: true });
const { t } = useI18n();
const { timeZone } = useFormat();
const firstTime = useSessionTime();
const now = useClock(60_000);
const MAX = 8;
const DAYS = 14;

const today = computed(() => dayIn(new Date(now.value), timeZone.value));
const shift = (day: string, days: number) =>
  new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
const part = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("fr", { timeZone: "UTC", ...options }).format(new Date(day));
const days = computed(() =>
  Array.from({ length: DAYS }, (_, index) => {
    const day = shift(today.value, index);
    return {
      day,
      weekday: index ? part(day, { weekday: "short" }) : t("home.today"),
      number: part(day, { day: "numeric" }),
      month: part(day, { month: "short" }),
      full: part(day, { weekday: "long", day: "numeric", month: "long" }),
    };
  }),
);
const shortDay = (date: string) =>
  part(date.slice(0, 10), { weekday: "short", day: "numeric", month: "short" });
const has = (day: string) => model.value.some((date) => date.startsWith(day));
const full = computed(() => model.value.length >= MAX);
const sorted = (dates: string[]) => [...new Set(dates)].sort();

function add(day: string) {
  if (full.value) return;
  // La même heure que les autres dates, 21 h sinon
  model.value = sorted([...model.value, firstTime(day, model.value.at(-1)?.slice(11))]);
}
function toggle(day: string) {
  if (has(day)) model.value = model.value.filter((date) => !date.startsWith(day));
  else add(day);
}
function setTime(date: string, event: Event) {
  const input = event.target as HTMLInputElement;
  // Champ vidé : on garde l'heure d'avant
  if (!input.value) return void (input.value = date.slice(11));
  const next = `${date.slice(0, 11)}${input.value}`;
  model.value = sorted(model.value.map((item) => (item === date ? next : item)));
}
/** Une autre heure le même jour, une heure plus tard */
function addTime(date: string) {
  const taken = new Set(model.value);
  let hour = Number(date.slice(11, 13));
  for (let index = 0; index < 24; index++) {
    hour = (hour + 1) % 24;
    const next = `${date.slice(0, 11)}${String(hour).padStart(2, "0")}${date.slice(13)}`;
    if (!taken.has(next)) return void (model.value = sorted([...model.value, next]));
  }
}
const calendar = useTemplateRef<HTMLInputElement>("calendar");
function pickFar(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.value && input.value >= today.value && !has(input.value)) add(input.value);
  input.value = "";
}
</script>

<template>
  <div class="grid grid-cols-1 gap-3">
    <div class="grid grid-cols-5 gap-1.5 sm:grid-cols-8">
      <ChoiceChip
        v-for="item in days"
        :key="item.day"
        class="flex-col gap-0! rounded-md py-1.5 leading-tight"
        :active="has(item.day)"
        :disabled="full && !has(item.day)"
        :aria-label="item.full"
        @click="toggle(item.day)"
      >
        <span class="text-xs first-letter:uppercase">{{ item.weekday }}</span>
        <span class="font-display text-xl leading-none font-semibold">{{ item.number }}</span>
        <span class="text-xs">{{ item.month }}</span>
      </ChoiceChip>
      <div class="relative grid">
        <ChoiceChip
          class="flex-col justify-center gap-1! rounded-md border-dashed py-1.5 text-xs leading-tight"
          :active="false"
          :disabled="full"
          @click="calendar?.showPicker()"
        >
          <UIcon name="i-lucide-calendar-search" class="size-5" />{{ $t("compose.otherDay") }}
        </ChoiceChip>
        <input
          ref="calendar"
          type="date"
          class="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0"
          tabindex="-1"
          aria-hidden="true"
          :min="today"
          @change="pickFar"
        />
      </div>
    </div>
    <ul v-if="model.length" class="grid grid-cols-1 gap-1.5">
      <li
        v-for="date in model"
        :key="date"
        class="flex items-center gap-2 rounded-md bg-elevated py-1.5 pr-1.5 pl-3"
      >
        <span class="min-w-0 grow truncate font-medium first-letter:uppercase">{{
          shortDay(date)
        }}</span>
        <input
          type="time"
          class="rounded-md bg-default px-2 py-1 font-medium tabular-nums scheme-light focus-visible:outline-2 focus-visible:outline-primary dark:scheme-dark"
          :value="date.slice(11)"
          :aria-label="$t('compose.timeOf', { day: shortDay(date) })"
          @change="setTime(date, $event)"
        />
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          icon="i-lucide-plus"
          :title="$t('compose.addTime')"
          :aria-label="$t('compose.addTime')"
          :disabled="full"
          @click="addTime(date)"
        />
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          icon="i-lucide-x"
          :aria-label="$t('sessions.removeDate')"
          @click="model = model.filter((item) => item !== date)"
        />
      </li>
    </ul>
    <p class="text-sm text-muted">
      {{ $t(model.length > 1 ? "compose.vote" : "compose.pickMany", { tz: timeZone }) }}
    </p>
  </div>
</template>
