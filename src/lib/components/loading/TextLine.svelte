<!--
@component
One line of placeholder text.

A `Bone` inside a box as tall as a line of the surrounding type, so a stack of these
takes exactly the height the real text will.

Usage:
```svelte
<p><TextLine w="70%" /><TextLine w="40%" /></p>
```
-->
<script lang="ts">
      import Bone from './Bone.svelte';

      interface Props {
		/** CSS width of the bone. @default '100%' */
		w?: string;
		/** Sit in a run of text (an inline-flex box) rather than take a line of its own. @default false */
		inline?: boolean;
	}
	let { w = '100%', inline = false }: Props = $props();
</script>

<span class="line" class:inline style:width={inline ? w : undefined}
	><Bone w={inline ? '100%' : w} h="0.72em" /></span
>

<style>
	.line {
		display: flex;
		align-items: center;
		height: 1lh;
	}

	.inline {
		display: inline-flex;
		vertical-align: top;
	}
</style>
