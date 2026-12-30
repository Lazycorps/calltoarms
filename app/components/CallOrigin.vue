<script setup lang="ts">
import type { CallDTO } from "#shared/types/api";
defineProps<{ call: CallDTO }>();
</script>

<template>
  <span>
    <template v-if="call.community">
      {{
        $t(call.isHost ? "call.yoursInGroup" : "call.inGroup", {
          name: call.host.displayName,
          community: call.community.name,
        })
      }}
    </template>
    <template v-else>
      {{ call.isHost ? $t("call.yours") : $t("call.by", { name: call.host.displayName }) }}
    </template>
  </span>
</template>
