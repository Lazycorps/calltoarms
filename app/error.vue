<script setup lang="ts">
defineProps<{ error: { statusCode?: number } }>();
const leave = () => clearError({ redirect: "/" });
</script>

<template>
  <UApp>
    <main class="mx-auto grid min-h-dvh max-w-md content-center gap-4 p-6">
      <h1 class="text-4xl font-semibold">
        {{ error.statusCode === 404 ? $t("common.notFound") : $t("errors.unexpected") }}
      </h1>
      <UButton class="justify-self-start" :label="$t('common.backHome')" @click="leave" />
    </main>
  </UApp>
</template>
