<script setup lang="ts">
import type { MeDTO } from "#shared/types/api";
import { isUsernameValid } from "#shared/utils/validation";
const store = useMeStore();
const route = useRoute();
const { busy, run } = useAction();
const username = ref("");
const terms = ref(false);
const age = ref(false);
const invalid = computed(() => username.value.length > 0 && !isUsernameValid(username.value));

async function submit() {
  await run(async () => {
    store.me = await $fetch<MeDTO>("/api/me/onboarding", {
      method: "POST",
      body: {
        username: username.value,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        acceptTerms: terms.value,
        confirmAge: age.value,
      },
    });
    const target = route.query.returnTo;
    const safe = typeof target === "string" && /^\/(?![/\\])/.test(target);
    await navigateTo(safe ? target : "/home");
  });
}
</script>

<template>
  <form class="mx-auto grid max-w-md gap-6 py-10" @submit.prevent="submit">
    <div>
      <h1 class="text-4xl font-semibold">{{ $t("welcome.title") }}</h1>
      <p class="mt-2 text-muted">{{ $t("welcome.intro") }}</p>
    </div>
    <UFormField
      :label="$t('welcome.username')"
      :help="invalid ? undefined : $t('welcome.usernameHelp')"
      :error="invalid ? $t('welcome.usernameHelp') : undefined"
    >
      <UInput
        v-model.trim="username"
        size="xl"
        class="w-full"
        maxlength="20"
        autofocus
        autocomplete="off"
      />
    </UFormField>
    <UCheckbox v-model="terms" :label="$t('welcome.terms')" />
    <UCheckbox v-model="age" :label="$t('welcome.age')" />
    <p class="flex gap-4 text-sm">
      <NuxtLink to="/terms" target="_blank" class="underline">{{
        $t("welcome.readTerms")
      }}</NuxtLink>
      <NuxtLink to="/privacy" target="_blank" class="underline">{{
        $t("welcome.readPrivacy")
      }}</NuxtLink>
    </p>
    <UButton
      type="submit"
      size="xl"
      class="justify-self-start"
      :label="$t('welcome.submit')"
      :loading="busy"
      :disabled="!isUsernameValid(username) || !terms || !age"
    />
  </form>
</template>
