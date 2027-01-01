var Diff = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // node_modules/diff/libesm/index.js
  var index_exports = {};
  __export(index_exports, {
    Diff: () => Diff,
    FILE_HEADERS_ONLY: () => FILE_HEADERS_ONLY,
    INCLUDE_HEADERS: () => INCLUDE_HEADERS,
    OMIT_HEADERS: () => OMIT_HEADERS,
    applyPatch: () => applyPatch,
    applyPatches: () => applyPatches,
    arrayDiff: () => arrayDiff,
    canonicalize: () => canonicalize,
    characterDiff: () => characterDiff,
    convertChangesToDMP: () => convertChangesToDMP,
    convertChangesToXML: () => convertChangesToXML,
    createPatch: () => createPatch,
    createTwoFilesPatch: () => createTwoFilesPatch,
    cssDiff: () => cssDiff,
    diffArrays: () => diffArrays,
    diffChars: () => diffChars,
    diffCss: () => diffCss,
    diffJson: () => diffJson,
    diffLines: () => diffLines,
    diffSentences: () => diffSentences,
    diffTrimmedLines: () => diffTrimmedLines,
    diffWords: () => diffWords,
    diffWordsWithSpace: () => diffWordsWithSpace,
    formatPatch: () => formatPatch,
    jsonDiff: () => jsonDiff,
    lineDiff: () => lineDiff,
    parsePatch: () => parsePatch,
    reversePatch: () => reversePatch,
    sentenceDiff: () => sentenceDiff,
    structuredPatch: () => structuredPatch,
    wordDiff: () => wordDiff,
    wordsWithSpaceDiff: () => wordsWithSpaceDiff
  });

  // node_modules/diff/libesm/util/yield.js
  var enqueueTaskCalls = 0;
  var lastSetTimeoutTime = 0;
  function enqueueTask(callback) {
    if (++enqueueTaskCalls % 10 == 0 && Date.now() - lastSetTimeoutTime >= 50) {
      lastSetTimeoutTime = Date.now();
      setTimeout(callback, 0);
      return;
    }
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      callback();
    };
    port2.postMessage(void 0);
  }

  // node_modules/diff/libesm/diff/base.js
  var Diff = class _Diff {
    diff(oldStr, newStr, options = {}) {
      let callback;
      if (typeof options === "function") {
        callback = options;
        options = {};
      } else if ("callback" in options) {
        callback = options.callback;
      }
      const oldString = this.castInput(oldStr, options);
      const newString = this.castInput(newStr, options);
      const oldTokens = this.removeEmpty(this.tokenize(oldString, options));
      const newTokens = this.removeEmpty(this.tokenize(newString, options));
      return this.diffWithOptionsObj(oldTokens, newTokens, options, callback);
    }
    diffWithOptionsObj(oldTokens, newTokens, options, callback) {
      var _a;
      const done = (lastComponent) => {
        let components = [];
        for (let component = lastComponent; component; ) {
          const previous = component.previousComponent;
          delete component.previousComponent;
          components.push(component);
          component = previous;
        }
        components.reverse();
        if (plan) {
          components = this.expandDiscarded(components, plan, options);
        }
        let value = this.buildValues(components, newTokens, oldTokens);
        value = this.postProcess(value, options);
        if (callback) {
          enqueueTask(function() {
            callback(value);
          });
          return void 0;
        } else {
          return value;
        }
      };
      let editLength = 1;
      let maxEditLength = oldTokens.length + newTokens.length;
      if (options.maxEditLength != null) {
        maxEditLength = Math.min(maxEditLength, options.maxEditLength);
      }
      const maxExecutionTime = (_a = options.timeout) !== null && _a !== void 0 ? _a : Infinity;
      const abortAfterTimestamp = Date.now() + maxExecutionTime;
      const oldNormalizedAll = oldTokens.map((token) => this.normalizeToken(token, options)), newNormalizedAll = newTokens.map((token) => this.normalizeToken(token, options));
      const plan = this.buildDiscardPlan(oldTokens, newTokens, oldNormalizedAll, newNormalizedAll, options);
      const oldNormalized = plan ? plan.discard.oldSkNorm : oldNormalizedAll;
      const newNormalized = plan ? plan.discard.newSkNorm : newNormalizedAll;
      const newLen = newNormalized.length, oldLen = oldNormalized.length;
      if (plan) {
        maxEditLength -= plan.discard.discardedOld + plan.discard.discardedNew;
      }
      if (maxEditLength < 0) {
        if (callback) {
          enqueueTask(function() {
            callback(void 0);
          });
        }
        return void 0;
      }
      const initialPath = { oldPos: -1, lastComponent: void 0 };
      let newPos = this.extractCommon(initialPath, newNormalized, oldNormalized, 0, options);
      if (initialPath.oldPos + 1 >= oldLen && newPos + 1 >= newLen) {
        return done(initialPath.lastComponent);
      }
      const offset = newLen + 1;
      const bestPath = new Array(oldLen + newLen + 3);
      bestPath[offset] = initialPath;
      let minDiagonalToConsider = -Infinity, maxDiagonalToConsider = Infinity;
      if (initialPath.oldPos + 1 >= oldLen) {
        maxDiagonalToConsider = -1;
      }
      if (newPos + 1 >= newLen) {
        minDiagonalToConsider = 1;
      }
      const execEditLength = () => {
        for (let k = Math.max(minDiagonalToConsider, -editLength); k <= Math.min(maxDiagonalToConsider, editLength); k += 2) {
          let basePath;
          const removePath = bestPath[offset + k - 1], addPath = bestPath[offset + k + 1];
          if (removePath) {
            bestPath[offset + k - 1] = void 0;
          }
          const canAdd = addPath && addPath.oldPos - k < newLen;
          const canRemove = removePath && removePath.oldPos + 1 < oldLen;
          if (!canAdd && !canRemove) {
            bestPath[offset + k] = void 0;
            continue;
          }
          if (!canRemove || canAdd && removePath.oldPos < addPath.oldPos) {
            basePath = this.addToPath(addPath, true, false, 0, options);
          } else {
            basePath = this.addToPath(removePath, false, true, 1, options);
          }
          newPos = this.extractCommon(basePath, newNormalized, oldNormalized, k, options);
          if (basePath.oldPos + 1 >= oldLen && newPos + 1 >= newLen) {
            return done(basePath.lastComponent) || true;
          } else {
            bestPath[offset + k] = basePath;
            if (basePath.oldPos + 1 >= oldLen) {
              maxDiagonalToConsider = Math.min(maxDiagonalToConsider, k - 1);
            }
            if (newPos + 1 >= newLen) {
              minDiagonalToConsider = Math.max(minDiagonalToConsider, k + 1);
            }
          }
        }
        editLength++;
      };
      if (callback) {
        (function exec() {
          enqueueTask(function() {
            if (editLength > maxEditLength || Date.now() > abortAfterTimestamp) {
              return callback(void 0);
            }
            if (!execEditLength()) {
              exec();
            }
          });
        })();
      } else {
        while (editLength <= maxEditLength && Date.now() <= abortAfterTimestamp) {
          const ret = execEditLength();
          if (ret) {
            return ret;
          }
        }
      }
    }
    addToPath(path, added, removed, oldPosInc, options) {
      const last = path.lastComponent;
      if (last && !options.oneChangePerToken && last.added === added && last.removed === removed) {
        return {
          oldPos: path.oldPos + oldPosInc,
          lastComponent: { count: last.count + 1, added, removed, previousComponent: last.previousComponent }
        };
      } else {
        return {
          oldPos: path.oldPos + oldPosInc,
          lastComponent: { count: 1, added, removed, previousComponent: last }
        };
      }
    }
    extractCommon(basePath, newTokens, oldTokens, k, options) {
      const newLen = newTokens.length, oldLen = oldTokens.length;
      let oldPos = basePath.oldPos, newPos = oldPos - k, commonCount = 0;
      while (newPos + 1 < newLen && oldPos + 1 < oldLen && this.equals(oldTokens[oldPos + 1], newTokens[newPos + 1], options)) {
        newPos++;
        oldPos++;
        commonCount++;
        if (options.oneChangePerToken) {
          basePath.lastComponent = { count: 1, previousComponent: basePath.lastComponent, added: false, removed: false };
        }
      }
      if (commonCount && !options.oneChangePerToken) {
        basePath.lastComponent = { count: commonCount, previousComponent: basePath.lastComponent, added: false, removed: false };
      }
      basePath.oldPos = oldPos;
      return newPos;
    }
    // Receives tokens that have already been through normalizeToken().
    equals(left, right, options) {
      if (options.comparator) {
        return options.comparator(left, right);
      } else {
        return left === right;
      }
    }
    // Maps a token to the form it should be compared in (e.g. lowercased). Called once per token up
    // front, rather than on every call to equals(), which the diff loop makes many times per token.
    // Subclasses that override this should build on super.normalizeToken() so that ignoreCase keeps
    // working.
    normalizeToken(token, options) {
      if (options.ignoreCase && typeof token === "string") {
        return token.toLowerCase();
      }
      return token;
    }
    /**
     * Builds a DiscardPlan by first cutting the maximal common prefix, then collecting the distinct
     * (normalized) token values on both sides of the rump and dropping every token whose value
     * does not occur on the other side, unless a custom comparator was passed or equals was
     * overridden. NaN is a special case that is dropped.
     *
     * (Note that our default equals() method just uses `===`, which is ALMOST an equivalence
     * relation except when one operand is NaN, in which case it always returns false, and is also
     * identical to the notion of equality used by `Set`s for all values except NaN. Thus under our
     * default notion of token equality, NaN tokens are never equal to anything, including other NaN
     * tokens, so ALWAYS represent insertions or deletions. Really this is a fairly silly special
     * case that is unlikely to come up, but we handle it just in case somebody calls diffArrays with
     * an array with NaN in it.)
     *
     * Returns undefined - and leaves the caller running the plain, unoptimised algorithm - if a
     * custom `comparator` was passed or `equals` is overridden by a subclass, since then we can't
     * collect each side's items in a Set to determine which items are unique to one side (as the
     * set's notion of equality may differ from the comparator's).
     */
    buildDiscardPlan(oldTokens, newTokens, oldNormalized, newNormalized, options) {
      if (options.comparator) {
        return void 0;
      }
      if (this.equals !== _Diff.prototype.equals) {
        return void 0;
      }
      const minLen = Math.min(oldNormalized.length, newNormalized.length);
      let prefixLen = 0;
      while (prefixLen < minLen && oldNormalized[prefixLen] === newNormalized[prefixLen]) {
        prefixLen++;
      }
      const oldValues = /* @__PURE__ */ new Set();
      for (let i = prefixLen; i < oldNormalized.length; i++) {
        oldValues.add(oldNormalized[i]);
      }
      const newValues = /* @__PURE__ */ new Set();
      for (let i = prefixLen; i < newNormalized.length; i++) {
        newValues.add(newNormalized[i]);
      }
      function buildSkeleton(norm, otherValues) {
        const skNorm = [];
        const skToOrig = [];
        for (let i = prefixLen; i < norm.length; i++) {
          if (!Number.isNaN(norm[i]) && otherValues.has(norm[i])) {
            skNorm.push(norm[i]);
            skToOrig.push(i);
          }
        }
        return { skNorm, skToOrig };
      }
      const oldS = buildSkeleton(oldNormalized, newValues);
      const newS = buildSkeleton(newNormalized, oldValues);
      return {
        prefixLen,
        discard: {
          oldSkNorm: oldS.skNorm,
          newSkNorm: newS.skNorm,
          oldSkToOrig: oldS.skToOrig,
          newSkToOrig: newS.skToOrig,
          discardedOld: oldNormalized.length - prefixLen - oldS.skNorm.length,
          discardedNew: newNormalized.length - prefixLen - newS.skNorm.length
        }
      };
    }
    /**
     * Reinstates both the common prefix and unique-to-one-side tokens dropped by buildDiscardPlan
     * into the main loop's output. Both `components` and the return value are in output order.
     */
    expandDiscarded(components, plan, options) {
      const { prefixLen, discard } = plan;
      const endOld = prefixLen + discard.discardedOld + discard.oldSkNorm.length;
      const endNew = prefixLen + discard.discardedNew + discard.newSkNorm.length;
      const out = [];
      function emit(count, added, removed) {
        if (options.oneChangePerToken) {
          for (let i = 0; i < count; i++) {
            out.push({ added, removed, count: 1 });
          }
        } else if (count) {
          out.push({ added, removed, count });
        }
      }
      emit(prefixLen, false, false);
      let skOld = 0, skNew = 0;
      let oldGapStart = prefixLen, newGapStart = prefixLen;
      for (const component of components) {
        if (component.added) {
          skNew += component.count;
        } else if (component.removed) {
          skOld += component.count;
        } else {
          let equalCount = 0;
          for (let i = 0; i < component.count; i++) {
            const oldGapEnd = discard.oldSkToOrig[skOld++];
            const newGapEnd = discard.newSkToOrig[skNew++];
            if (oldGapEnd !== oldGapStart || newGapEnd !== newGapStart) {
              emit(equalCount, false, false);
              equalCount = 0;
              emit(oldGapEnd - oldGapStart, false, true);
              emit(newGapEnd - newGapStart, true, false);
            }
            equalCount++;
            oldGapStart = oldGapEnd + 1;
            newGapStart = newGapEnd + 1;
          }
          emit(equalCount, false, false);
        }
      }
      emit(endOld - oldGapStart, false, true);
      emit(endNew - newGapStart, true, false);
      return out;
    }
    removeEmpty(array) {
      const ret = [];
      for (let i = 0; i < array.length; i++) {
        if (array[i]) {
          ret.push(array[i]);
        }
      }
      return ret;
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    castInput(value, options) {
      return value;
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    tokenize(value, options) {
      return Array.from(value);
    }
    join(chars) {
      return chars.join("");
    }
    postProcess(changeObjects, options) {
      return changeObjects;
    }
    get useLongestToken() {
      return false;
    }
    buildValues(components, newTokens, oldTokens) {
      const componentLen = components.length;
      let componentPos = 0, newPos = 0, oldPos = 0;
      for (; componentPos < componentLen; componentPos++) {
        const component = components[componentPos];
        if (!component.removed) {
          if (!component.added && this.useLongestToken) {
            let value = newTokens.slice(newPos, newPos + component.count);
            value = value.map(function(value2, i) {
              const oldValue = oldTokens[oldPos + i];
              return oldValue.length > value2.length ? oldValue : value2;
            });
            component.value = this.join(value);
          } else {
            component.value = this.join(newTokens.slice(newPos, newPos + component.count));
          }
          newPos += component.count;
          if (!component.added) {
            oldPos += component.count;
          }
        } else {
          component.value = this.join(oldTokens.slice(oldPos, oldPos + component.count));
          oldPos += component.count;
        }
      }
      return components;
    }
  };

  // node_modules/diff/libesm/diff/character.js
  var CharacterDiff = class extends Diff {
  };
  var characterDiff = new CharacterDiff();
  function diffChars(oldStr, newStr, options) {
    return characterDiff.diff(oldStr, newStr, options);
  }

  // node_modules/diff/libesm/util/string.js
  function longestCommonPrefix(str1, str2) {
    let i;
    for (i = 0; i < str1.length && i < str2.length; i++) {
      if (str1[i] != str2[i]) {
        return str1.slice(0, i);
      }
    }
    return str1.slice(0, i);
  }
  function longestCommonSuffix(str1, str2) {
    let i;
    if (!str1 || !str2 || str1[str1.length - 1] != str2[str2.length - 1]) {
      return "";
    }
    for (i = 0; i < str1.length && i < str2.length; i++) {
      if (str1[str1.length - (i + 1)] != str2[str2.length - (i + 1)]) {
        return str1.slice(-i);
      }
    }
    return str1.slice(-i);
  }
  function replacePrefix(string, oldPrefix, newPrefix) {
    if (string.slice(0, oldPrefix.length) != oldPrefix) {
      throw Error(`string ${JSON.stringify(string)} doesn't start with prefix ${JSON.stringify(oldPrefix)}; this is a bug`);
    }
    return newPrefix + string.slice(oldPrefix.length);
  }
  function replaceSuffix(string, oldSuffix, newSuffix) {
    if (!oldSuffix) {
      return string + newSuffix;
    }
    if (string.slice(-oldSuffix.length) != oldSuffix) {
      throw Error(`string ${JSON.stringify(string)} doesn't end with suffix ${JSON.stringify(oldSuffix)}; this is a bug`);
    }
    return string.slice(0, -oldSuffix.length) + newSuffix;
  }
  function removePrefix(string, oldPrefix) {
    return replacePrefix(string, oldPrefix, "");
  }
  function removeSuffix(string, oldSuffix) {
    return replaceSuffix(string, oldSuffix, "");
  }
  function maximumOverlap(string1, string2) {
    return string2.slice(0, overlapCount(string1, string2));
  }
  function overlapCount(a, b) {
    let startA = 0;
    if (a.length > b.length) {
      startA = a.length - b.length;
    }
    let endB = b.length;
    if (a.length < b.length) {
      endB = a.length;
    }
    const map = Array(endB);
    let k = 0;
    map[0] = 0;
    for (let j = 1; j < endB; j++) {
      if (b[j] == b[k]) {
        map[j] = map[k];
      } else {
        map[j] = k;
      }
      while (k > 0 && b[j] != b[k]) {
        k = map[k];
      }
      if (b[j] == b[k]) {
        k++;
      }
    }
    k = 0;
    for (let i = startA; i < a.length; i++) {
      while (k > 0 && a[i] != b[k]) {
        k = map[k];
      }
      if (a[i] == b[k]) {
        k++;
      }
    }
    return k;
  }
  function hasOnlyWinLineEndings(string) {
    return string.includes("\r\n") && !string.startsWith("\n") && !string.match(/[^\r]\n/);
  }
  function hasOnlyUnixLineEndings(string) {
    return !string.includes("\r\n") && string.includes("\n");
  }
  function segment(string, segmenter) {
    const parts = [];
    for (const segmentObj of Array.from(segmenter.segment(string))) {
      const segment2 = segmentObj.segment;
      if (parts.length && /\s/.test(parts[parts.length - 1]) && /\s/.test(segment2)) {
        parts[parts.length - 1] += segment2;
      } else {
        parts.push(segment2);
      }
    }
    return parts;
  }
  function trailingWs(string, segmenter) {
    if (segmenter) {
      return leadingAndTrailingWs(string, segmenter)[1];
    }
    let i;
    for (i = string.length - 1; i >= 0; i--) {
      if (!string[i].match(/\s/)) {
        break;
      }
    }
    return string.substring(i + 1);
  }
  function leadingWs(string, segmenter) {
    if (segmenter) {
      return leadingAndTrailingWs(string, segmenter)[0];
    }
    const match = string.match(/^\s*/);
    return match ? match[0] : "";
  }
  function leadingAndTrailingWs(string, segmenter) {
    if (!segmenter) {
      return [leadingWs(string), trailingWs(string)];
    }
    if (segmenter.resolvedOptions().granularity != "word") {
      throw new Error('The segmenter passed must have a granularity of "word"');
    }
    const segments = segment(string, segmenter);
    const firstSeg = segments[0];
    const lastSeg = segments[segments.length - 1];
    const head = /\s/.test(firstSeg) ? firstSeg : "";
    const tail = /\s/.test(lastSeg) ? lastSeg : "";
    return [head, tail];
  }

  // node_modules/diff/libesm/diff/word.js
  var extendedWordChars = "a-zA-Z0-9_\\u{AD}\\u{C0}-\\u{D6}\\u{D8}-\\u{F6}\\u{F8}-\\u{2C6}\\u{2C8}-\\u{2D7}\\u{2DE}-\\u{2FF}\\u{1E00}-\\u{1EFF}";
  var tokenizeIncludingWhitespace = new RegExp(`[${extendedWordChars}]+|\\s+|[^${extendedWordChars}]`, "ug");
  var WordDiff = class extends Diff {
    normalizeToken(token, options) {
      return super.normalizeToken(token, options).trim();
    }
    tokenize(value, options = {}) {
      let parts;
      if (options.intlSegmenter) {
        const segmenter = options.intlSegmenter;
        if (segmenter.resolvedOptions().granularity != "word") {
          throw new Error('The segmenter passed must have a granularity of "word"');
        }
        parts = segment(value, segmenter);
      } else {
        parts = value.match(tokenizeIncludingWhitespace) || [];
      }
      const tokens = [];
      let prevPart = null;
      parts.forEach((part) => {
        if (/\s/.test(part)) {
          if (prevPart == null) {
            tokens.push(part);
          } else {
            tokens.push(tokens.pop() + part);
          }
        } else if (prevPart != null && /\s/.test(prevPart)) {
          if (tokens[tokens.length - 1] == prevPart) {
            tokens.push(tokens.pop() + part);
          } else {
            tokens.push(prevPart + part);
          }
        } else {
          tokens.push(part);
        }
        prevPart = part;
      });
      return tokens;
    }
    join(tokens) {
      return tokens.map((token, i) => {
        if (i == 0) {
          return token;
        } else {
          return token.replace(/^\s+/, "");
        }
      }).join("");
    }
    postProcess(changes, options) {
      if (!changes.length) {
        return changes;
      }
      if (!options.oneChangePerToken) {
        dedupeWhitespaceInDiff(changes, options.intlSegmenter);
        return changes;
      }
      const groupedChanges = [];
      let currentGroup = [changes.shift()];
      for (const change of changes) {
        if (change.added == currentGroup[0].added && change.removed == currentGroup[0].removed) {
          currentGroup.push(change);
        } else {
          groupedChanges.push({
            added: currentGroup[0].added,
            removed: currentGroup[0].removed,
            value: this.join(currentGroup.map((change2) => change2.value)),
            count: currentGroup.length
          });
          currentGroup = [change];
        }
      }
      groupedChanges.push({
        added: currentGroup[0].added,
        removed: currentGroup[0].removed,
        value: this.join(currentGroup.map((change) => change.value)),
        count: currentGroup.length
      });
      dedupeWhitespaceInDiff(groupedChanges, options.intlSegmenter);
      const result = [];
      for (const change of groupedChanges) {
        for (const [i, token] of this.tokenize(change.value, options).entries()) {
          result.push({
            added: change.added,
            removed: change.removed,
            value: i == 0 ? token : token.substring(leadingWs(token, options.intlSegmenter).length),
            count: 1
          });
        }
      }
      return result;
    }
  };
  var wordDiff = new WordDiff();
  function diffWords(oldStr, newStr, options) {
    if ((options === null || options === void 0 ? void 0 : options.ignoreWhitespace) != null && !options.ignoreWhitespace) {
      return diffWordsWithSpace(oldStr, newStr, options);
    }
    return wordDiff.diff(oldStr, newStr, options);
  }
  function dedupeWhitespaceInDiff(changes, segmenter) {
    let lastKeep = null;
    let insertion = null;
    let deletion = null;
    changes.forEach((change) => {
      if (change.added) {
        insertion = change;
      } else if (change.removed) {
        deletion = change;
      } else {
        if (insertion || deletion) {
          dedupeWhitespaceInChangeObjects(lastKeep, deletion, insertion, change, segmenter);
        }
        lastKeep = change;
        insertion = null;
        deletion = null;
      }
    });
    if (insertion || deletion) {
      dedupeWhitespaceInChangeObjects(lastKeep, deletion, insertion, null, segmenter);
    }
  }
  function dedupeWhitespaceInChangeObjects(startKeep, deletion, insertion, endKeep, segmenter) {
    if (deletion && insertion) {
      const [oldWsPrefix, oldWsSuffix] = leadingAndTrailingWs(deletion.value, segmenter);
      const [newWsPrefix, newWsSuffix] = leadingAndTrailingWs(insertion.value, segmenter);
      if (startKeep) {
        const commonWsPrefix = longestCommonPrefix(oldWsPrefix, newWsPrefix);
        startKeep.value = replaceSuffix(startKeep.value, newWsPrefix, commonWsPrefix);
        deletion.value = removePrefix(deletion.value, commonWsPrefix);
        insertion.value = removePrefix(insertion.value, commonWsPrefix);
      }
      if (endKeep) {
        const commonWsSuffix = longestCommonSuffix(oldWsSuffix, newWsSuffix);
        endKeep.value = replacePrefix(endKeep.value, newWsSuffix, commonWsSuffix);
        deletion.value = removeSuffix(deletion.value, commonWsSuffix);
        insertion.value = removeSuffix(insertion.value, commonWsSuffix);
      }
    } else if (insertion) {
      if (startKeep) {
        const ws = leadingWs(insertion.value, segmenter);
        insertion.value = insertion.value.substring(ws.length);
      }
      if (endKeep) {
        const ws = leadingWs(endKeep.value, segmenter);
        endKeep.value = endKeep.value.substring(ws.length);
      }
    } else if (startKeep && endKeep) {
      const newWsFull = leadingWs(endKeep.value, segmenter), [delWsStart, delWsEnd] = leadingAndTrailingWs(deletion.value, segmenter);
      const newWsStart = longestCommonPrefix(newWsFull, delWsStart);
      deletion.value = removePrefix(deletion.value, newWsStart);
      const newWsEnd = longestCommonSuffix(removePrefix(newWsFull, newWsStart), delWsEnd);
      deletion.value = removeSuffix(deletion.value, newWsEnd);
      endKeep.value = replacePrefix(endKeep.value, newWsFull, newWsEnd);
      startKeep.value = replaceSuffix(startKeep.value, newWsFull, newWsFull.slice(0, newWsFull.length - newWsEnd.length));
    } else if (endKeep) {
      const endKeepWsPrefix = leadingWs(endKeep.value, segmenter);
      const deletionWsSuffix = trailingWs(deletion.value, segmenter);
      const overlap = maximumOverlap(deletionWsSuffix, endKeepWsPrefix);
      deletion.value = removeSuffix(deletion.value, overlap);
    } else if (startKeep) {
      const startKeepWsSuffix = trailingWs(startKeep.value, segmenter);
      const deletionWsPrefix = leadingWs(deletion.value, segmenter);
      const overlap = maximumOverlap(startKeepWsSuffix, deletionWsPrefix);
      deletion.value = removePrefix(deletion.value, overlap);
    }
  }
  var WordsWithSpaceDiff = class extends Diff {
    tokenize(value) {
      const regex = new RegExp(`(\\r?\\n)|[${extendedWordChars}]+|[^\\S\\n\\r]+|[^${extendedWordChars}]`, "ug");
      return value.match(regex) || [];
    }
  };
  var wordsWithSpaceDiff = new WordsWithSpaceDiff();
  function diffWordsWithSpace(oldStr, newStr, options) {
    return wordsWithSpaceDiff.diff(oldStr, newStr, options);
  }

  // node_modules/diff/libesm/util/params.js
  function generateOptions(options, defaults) {
    if (typeof options === "function") {
      defaults.callback = options;
    } else if (options) {
      for (const name in options) {
        if (Object.prototype.hasOwnProperty.call(options, name)) {
          defaults[name] = options[name];
        }
      }
    }
    return defaults;
  }

  // node_modules/diff/libesm/diff/line.js
  var LineDiff = class extends Diff {
    constructor() {
      super(...arguments);
      this.tokenize = tokenize;
    }
    normalizeToken(token, options) {
      token = super.normalizeToken(token, options);
      if (options.ignoreWhitespace) {
        if (!options.newlineIsToken || !token.includes("\n")) {
          token = token.trim();
        }
      } else if (options.ignoreNewlineAtEof && !options.newlineIsToken) {
        if (token.endsWith("\n")) {
          token = token.slice(0, -1);
        }
      }
      return token;
    }
  };
  var lineDiff = new LineDiff();
  function diffLines(oldStr, newStr, options) {
    return lineDiff.diff(oldStr, newStr, options);
  }
  function diffTrimmedLines(oldStr, newStr, options) {
    options = generateOptions(options, { ignoreWhitespace: true });
    return lineDiff.diff(oldStr, newStr, options);
  }
  function tokenize(value, options) {
    if (options.stripTrailingCr) {
      value = value.replace(/\r\n/g, "\n");
    }
    if (options.newlineIsToken) {
      const tokens = value.split(/(\n|\r\n)/);
      if (!tokens[tokens.length - 1]) {
        tokens.pop();
      }
      return tokens;
    }
    return value.match(/.*?\n|.+$/gs) || [];
  }

  // node_modules/diff/libesm/diff/sentence.js
  var SentenceDiff = class extends Diff {
    tokenize(value) {
      const result = [], sentenceBreak = /[.!?](\s+)/g;
      let tokenStartI = 0, match;
      while (match = sentenceBreak.exec(value)) {
        result.push(value.slice(tokenStartI, match.index + 1));
        result.push(match[1]);
        tokenStartI = sentenceBreak.lastIndex;
      }
      if (tokenStartI < value.length) {
        result.push(value.slice(tokenStartI));
      }
      return result;
    }
  };
  var sentenceDiff = new SentenceDiff();
  function diffSentences(oldStr, newStr, options) {
    return sentenceDiff.diff(oldStr, newStr, options);
  }

  // node_modules/diff/libesm/diff/css.js
  var CssDiff = class extends Diff {
    tokenize(value) {
      return value.split(/([{}:;,]|\s+)/);
    }
  };
  var cssDiff = new CssDiff();
  function diffCss(oldStr, newStr, options) {
    return cssDiff.diff(oldStr, newStr, options);
  }

  // node_modules/diff/libesm/diff/json.js
  var JsonDiff = class extends Diff {
    constructor() {
      super(...arguments);
      this.tokenize = tokenize;
    }
    get useLongestToken() {
      return true;
    }
    castInput(value, options) {
      const { undefinedReplacement, stringifyReplacer = (k, v) => typeof v === "undefined" ? undefinedReplacement : v } = options;
      return typeof value === "string" ? value : JSON.stringify(canonicalize(value, null, null, stringifyReplacer), null, "  ");
    }
    normalizeToken(token, options) {
      return super.normalizeToken(token, options).replace(/,([\r\n])/g, "$1");
    }
  };
  var jsonDiff = new JsonDiff();
  function diffJson(oldStr, newStr, options) {
    return jsonDiff.diff(oldStr, newStr, options);
  }
  function canonicalize(obj, stack, replacementStack, replacer, key, holder = { "": obj }) {
    stack = stack || [];
    replacementStack = replacementStack || [];
    if (typeof obj === "object" && obj !== null || typeof obj === "function" || typeof obj === "bigint") {
      const toJSON = obj.toJSON;
      if (typeof toJSON === "function") {
        obj = Reflect.apply(toJSON, obj, [key === void 0 ? "" : key]);
      }
    }
    if (replacer) {
      obj = Reflect.apply(replacer, holder, [key === void 0 ? "" : key, obj]);
    }
    if ("isRawJSON" in JSON) {
      const isRawJSON = JSON.isRawJSON;
      if (isRawJSON(obj)) {
        return obj;
      }
    }
    obj = unboxJsonPrimitiveWrapper(obj);
    if (typeof obj === "bigint") {
      throw new TypeError("Do not know how to serialize a BigInt");
    }
    if (key === void 0 && isUnrepresentableInJson(obj)) {
      return void 0;
    }
    let i;
    for (i = 0; i < stack.length; i += 1) {
      if (stack[i] === obj) {
        return replacementStack[i];
      }
    }
    let canonicalizedObj;
    if ("[object Array]" === Object.prototype.toString.call(obj)) {
      stack.push(obj);
      const length = obj.length;
      canonicalizedObj = new Array(length);
      replacementStack.push(canonicalizedObj);
      for (i = 0; i < length; i += 1) {
        const canonicalizedValue = canonicalize(obj[i], stack, replacementStack, replacer, String(i), obj);
        canonicalizedObj[i] = isUnrepresentableInJson(canonicalizedValue) ? null : canonicalizedValue;
      }
      stack.pop();
      replacementStack.pop();
      return canonicalizedObj;
    }
    if (typeof obj === "object" && obj !== null) {
      stack.push(obj);
      canonicalizedObj = /* @__PURE__ */ Object.create(null);
      replacementStack.push(canonicalizedObj);
      const sortedKeys = [];
      let key2;
      for (key2 in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, key2)) {
          sortedKeys.push(key2);
        }
      }
      sortedKeys.sort();
      for (i = 0; i < sortedKeys.length; i += 1) {
        key2 = sortedKeys[i];
        const canonicalizedValue = canonicalize(obj[key2], stack, replacementStack, replacer, key2, obj);
        if (!isUnrepresentableInJson(canonicalizedValue)) {
          canonicalizedObj[key2] = canonicalizedValue;
        }
      }
      stack.pop();
      replacementStack.pop();
    } else {
      canonicalizedObj = obj;
    }
    return canonicalizedObj;
  }
  function isUnrepresentableInJson(value) {
    return typeof value === "undefined" || typeof value === "function" || typeof value === "symbol";
  }
  function unboxJsonPrimitiveWrapper(value) {
    if (typeof value !== "object" || value === null) {
      return value;
    }
    const objectTag = Object.prototype.toString.call(value);
    try {
      switch (objectTag) {
        case "[object String]":
          return String.prototype.valueOf.call(value);
        case "[object Number]":
          return Number.prototype.valueOf.call(value);
        case "[object Boolean]":
          return Boolean.prototype.valueOf.call(value);
        case "[object BigInt]":
          return BigInt.prototype.valueOf.call(value);
        default:
          return value;
      }
    } catch (_a) {
      return value;
    }
  }

  // node_modules/diff/libesm/diff/array.js
  var ArrayDiff = class extends Diff {
    tokenize(value) {
      return value.slice();
    }
    join(value) {
      return value;
    }
    removeEmpty(value) {
      return value;
    }
  };
  var arrayDiff = new ArrayDiff();
  function diffArrays(oldArr, newArr, options) {
    return arrayDiff.diff(oldArr, newArr, options);
  }

  // node_modules/diff/libesm/patch/line-endings.js
  function unixToWin(patch) {
    if (Array.isArray(patch)) {
      return patch.map((p) => unixToWin(p));
    }
    return {
      ...patch,
      hunks: patch.hunks.map((hunk) => ({
        ...hunk,
        lines: hunk.lines.map((line, i) => {
          var _a;
          return line.startsWith("\\") || line.endsWith("\r") || ((_a = hunk.lines[i + 1]) === null || _a === void 0 ? void 0 : _a.startsWith("\\")) ? line : line + "\r";
        })
      }))
    };
  }
  function winToUnix(patch) {
    if (Array.isArray(patch)) {
      return patch.map((p) => winToUnix(p));
    }
    return {
      ...patch,
      hunks: patch.hunks.map((hunk) => ({
        ...hunk,
        lines: hunk.lines.map((line, i) => {
          var _a;
          return line.endsWith("\r") && !((_a = hunk.lines[i + 1]) === null || _a === void 0 ? void 0 : _a.startsWith("\\")) ? line.substring(0, line.length - 1) : line;
        })
      }))
    };
  }
  function isUnix(patch) {
    if (!Array.isArray(patch)) {
      patch = [patch];
    }
    return !patch.some((index) => index.hunks.some((hunk) => hunk.lines.some((line, i) => {
      var _a;
      return !line.startsWith("\\") && line.endsWith("\r") && !((_a = hunk.lines[i + 1]) === null || _a === void 0 ? void 0 : _a.startsWith("\\"));
    })));
  }
  function isWin(patch) {
    if (!Array.isArray(patch)) {
      patch = [patch];
    }
    return patch.some((index) => index.hunks.some((hunk) => hunk.lines.some(
      // A trailing '\r' before a "\ No newline at end of file" marker is a literal carriage
      // return in the final line's content, not a Windows line ending, so it isn't evidence that
      // the patch uses Windows line endings.
      (line, i) => {
        var _a;
        return line.endsWith("\r") && !((_a = hunk.lines[i + 1]) === null || _a === void 0 ? void 0 : _a.startsWith("\\"));
      }
    ))) && patch.every((index) => index.hunks.every((hunk) => hunk.lines.every((line, i) => {
      var _a;
      return line.startsWith("\\") || line.endsWith("\r") || ((_a = hunk.lines[i + 1]) === null || _a === void 0 ? void 0 : _a.startsWith("\\"));
    })));
  }

  // node_modules/diff/libesm/patch/parse.js
  function parsePatch(uniDiff) {
    const diffstr = uniDiff.split(/\n/), list = [];
    if (diffstr[diffstr.length - 1] == "") {
      diffstr.pop();
    }
    const isWindowsPatch = diffstr.length > 0 && diffstr.every((line) => line.endsWith("\r"));
    let i = 0;
    function isGitDiffHeader(line) {
      return /^diff --git /.test(line);
    }
    function isDiffHeader(line) {
      return isGitDiffHeader(line) || /^Index:\s/.test(line) || /^diff(?: -r \w+)+\s/.test(line);
    }
    function isFileHeader(line) {
      return /^(---|\+\+\+)\s/.test(line);
    }
    function isHunkHeader(line) {
      return /^@@\s/.test(line);
    }
    function isEmailSignatureSeparator(line) {
      return line === "-- ";
    }
    function parseIndex() {
      var _a;
      const index = {};
      index.hunks = [];
      list.push(index);
      let seenDiffHeader = false;
      while (i < diffstr.length) {
        const line = diffstr[i];
        if (isFileHeader(line) || isHunkHeader(line)) {
          break;
        }
        if (isGitDiffHeader(line)) {
          if (seenDiffHeader) {
            return;
          }
          seenDiffHeader = true;
          index.isGit = true;
          const paths = parseGitDiffHeader(line);
          if (paths) {
            index.oldFileName = paths.oldFileName;
            index.newFileName = paths.newFileName;
          }
          i++;
          while (i < diffstr.length) {
            const extLine = diffstr[i];
            if (isFileHeader(extLine) || isHunkHeader(extLine) || isDiffHeader(extLine)) {
              break;
            }
            const renameFromMatch = /^rename from (.*)/.exec(extLine);
            if (renameFromMatch) {
              index.oldFileName = "a/" + unquoteIfQuoted(renameFromMatch[1]);
              index.isRename = true;
            }
            const renameToMatch = /^rename to (.*)/.exec(extLine);
            if (renameToMatch) {
              index.newFileName = "b/" + unquoteIfQuoted(renameToMatch[1]);
              index.isRename = true;
            }
            const copyFromMatch = /^copy from (.*)/.exec(extLine);
            if (copyFromMatch) {
              index.oldFileName = "a/" + unquoteIfQuoted(copyFromMatch[1]);
              index.isCopy = true;
            }
            const copyToMatch = /^copy to (.*)/.exec(extLine);
            if (copyToMatch) {
              index.newFileName = "b/" + unquoteIfQuoted(copyToMatch[1]);
              index.isCopy = true;
            }
            const newFileModeMatch = /^new file mode (\d+)/.exec(extLine);
            if (newFileModeMatch) {
              index.isCreate = true;
              index.newMode = newFileModeMatch[1];
            }
            const deletedFileModeMatch = /^deleted file mode (\d+)/.exec(extLine);
            if (deletedFileModeMatch) {
              index.isDelete = true;
              index.oldMode = deletedFileModeMatch[1];
            }
            const oldModeMatch = /^old mode (\d+)/.exec(extLine);
            if (oldModeMatch) {
              index.oldMode = oldModeMatch[1];
            }
            const newModeMatch = /^new mode (\d+)/.exec(extLine);
            if (newModeMatch) {
              index.newMode = newModeMatch[1];
            }
            if (/^Binary files /.test(extLine)) {
              index.isBinary = true;
            }
            i++;
          }
          continue;
        } else if (isDiffHeader(line)) {
          if (seenDiffHeader) {
            return;
          }
          seenDiffHeader = true;
          const headerMatch = /^(?:Index:|diff(?: -r \w+)+)\s+/.exec(line);
          if (headerMatch) {
            index.index = unquoteIfQuoted(line.substring(headerMatch[0].length).trim());
          }
        }
        i++;
      }
      parseFileHeader(index);
      parseFileHeader(index);
      if (index.oldFileName === void 0 !== (index.newFileName === void 0)) {
        throw new Error("Missing " + (index.oldFileName !== void 0 ? '"+++ ..."' : '"--- ..."') + " file header for " + ((_a = index.oldFileName) !== null && _a !== void 0 ? _a : index.newFileName));
      }
      while (i < diffstr.length) {
        const line = diffstr[i];
        if (isDiffHeader(line) || isFileHeader(line) || /^===================================================================/.test(line)) {
          break;
        } else if (isHunkHeader(line)) {
          index.hunks.push(parseHunk());
        } else {
          i++;
        }
      }
    }
    function parseGitDiffHeader(line) {
      const rest = line.substring("diff --git ".length);
      if (rest.startsWith('"')) {
        const oldPath = parseQuotedFileName(rest);
        if (oldPath === null) {
          return null;
        }
        const afterOld = rest.substring(oldPath.rawLength + 1);
        let newFileName;
        if (afterOld.startsWith('"')) {
          const newPath = parseQuotedFileName(afterOld);
          if (newPath === null) {
            return null;
          }
          newFileName = newPath.fileName;
        } else {
          newFileName = afterOld;
        }
        return {
          oldFileName: oldPath.fileName,
          newFileName
        };
      }
      const quoteIdx = rest.indexOf('"');
      if (quoteIdx > 0) {
        const oldFileName = rest.substring(0, quoteIdx - 1);
        const newPath = parseQuotedFileName(rest.substring(quoteIdx));
        if (newPath === null) {
          return null;
        }
        return {
          oldFileName,
          newFileName: newPath.fileName
        };
      }
      if (rest.startsWith("a/")) {
        const splits = [];
        let idx = 0;
        while (true) {
          idx = rest.indexOf(" b/", idx + 1);
          if (idx === -1) {
            break;
          }
          splits.push(idx);
        }
        if (splits.length > 0) {
          const mid = splits[Math.floor(splits.length / 2)];
          return {
            oldFileName: rest.substring(0, mid),
            newFileName: rest.substring(mid + 1)
          };
        }
      }
      return null;
    }
    function unquoteIfQuoted(s) {
      if (s.startsWith('"')) {
        const parsed = parseQuotedFileName(s);
        if (parsed) {
          return parsed.fileName;
        }
      }
      return s;
    }
    function parseQuotedFileName(s) {
      if (!s.startsWith('"')) {
        return null;
      }
      let result = "";
      let j = 1;
      while (j < s.length) {
        if (s[j] === '"') {
          return { fileName: result, rawLength: j + 1 };
        }
        if (s[j] === "\\" && j + 1 < s.length) {
          j++;
          switch (s[j]) {
            case "a":
              result += "\x07";
              break;
            case "b":
              result += "\b";
              break;
            case "f":
              result += "\f";
              break;
            case "n":
              result += "\n";
              break;
            case "r":
              result += "\r";
              break;
            case "t":
              result += "	";
              break;
            case "v":
              result += "\v";
              break;
            case "\\":
              result += "\\";
              break;
            case '"':
              result += '"';
              break;
            case "0":
            case "1":
            case "2":
            case "3":
            case "4":
            case "5":
            case "6":
            case "7": {
              if (j + 2 >= s.length || s[j + 1] < "0" || s[j + 1] > "7" || s[j + 2] < "0" || s[j + 2] > "7") {
                return null;
              }
              const bytes = [parseInt(s.substring(j, j + 3), 8)];
              j += 3;
              while (s[j] === "\\" && s[j + 1] >= "0" && s[j + 1] <= "7") {
                if (j + 3 >= s.length || s[j + 2] < "0" || s[j + 2] > "7" || s[j + 3] < "0" || s[j + 3] > "7") {
                  return null;
                }
                bytes.push(parseInt(s.substring(j + 1, j + 4), 8));
                j += 4;
              }
              result += new TextDecoder("utf-8", { ignoreBOM: true }).decode(new Uint8Array(bytes));
              continue;
            }
            // Note that in C, there are also three kinds of hex escape sequences:
            // - \xhh
            // - \uhhhh
            // - \Uhhhhhhhh
            // We do not bother to parse them here because, so far as we know,
            // they are never emitted by any tools that generate unified diff
            // format diffs, and so for now jsdiff does not consider them legal.
            default:
              return null;
          }
        } else {
          result += s[j];
        }
        j++;
      }
      return null;
    }
    function parseFileHeader(index) {
      const fileHeaderMatch = /^(---|\+\+\+)\s+/.exec(diffstr[i]);
      if (fileHeaderMatch) {
        const prefix = fileHeaderMatch[1], data = diffstr[i].substring(3).trim().split("	", 2), header = (data[1] || "").trim();
        let fileName = data[0];
        if (fileName.startsWith('"')) {
          fileName = unquoteIfQuoted(fileName);
        } else {
          fileName = fileName.replace(/\\\\/g, "\\");
        }
        if (prefix === "---") {
          index.oldFileName = fileName;
          index.oldHeader = header;
        } else {
          index.newFileName = fileName;
          index.newHeader = header;
        }
        i++;
      }
    }
    function parseHunk() {
      var _a;
      const chunkHeaderIndex = i, chunkHeaderLine = diffstr[i++], chunkHeader = chunkHeaderLine.split(/@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
      const hunk = {
        oldStart: +chunkHeader[1],
        oldLines: typeof chunkHeader[2] === "undefined" ? 1 : +chunkHeader[2],
        newStart: +chunkHeader[3],
        newLines: typeof chunkHeader[4] === "undefined" ? 1 : +chunkHeader[4],
        lines: []
      };
      if (hunk.oldLines === 0) {
        hunk.oldStart += 1;
      }
      if (hunk.newLines === 0) {
        hunk.newStart += 1;
      }
      let addCount = 0, removeCount = 0;
      for (; i < diffstr.length && (removeCount < hunk.oldLines || addCount < hunk.newLines || ((_a = diffstr[i]) === null || _a === void 0 ? void 0 : _a.startsWith("\\"))); i++) {
        const isBlankContextLine = diffstr[i] === "" || isWindowsPatch && diffstr[i] === "\r";
        const operation = isBlankContextLine ? " " : diffstr[i][0];
        if (operation === "+" || operation === "-" || operation === " " || operation === "\\") {
          hunk.lines.push(diffstr[i]);
          if (operation === "+") {
            addCount++;
          } else if (operation === "-") {
            removeCount++;
          } else if (operation === " ") {
            addCount++;
            removeCount++;
          }
        } else {
          throw new Error(`Hunk at line ${chunkHeaderIndex + 1} contained invalid line ${diffstr[i]}`);
        }
      }
      if (!addCount && hunk.newLines === 1) {
        hunk.newLines = 0;
      }
      if (!removeCount && hunk.oldLines === 1) {
        hunk.oldLines = 0;
      }
      if (addCount !== hunk.newLines) {
        throw new Error(`New line count did not match for hunk at line ${chunkHeaderIndex + 1}; expected ${hunk.newLines} but got ${addCount}`);
      }
      if (removeCount !== hunk.oldLines) {
        throw new Error(`Old line count did not match for hunk at line ${chunkHeaderIndex + 1}; expected ${hunk.oldLines} but got ${removeCount}`);
      }
      if (i < diffstr.length && diffstr[i] && /^[+ -]/.test(diffstr[i]) && !isFileHeader(diffstr[i]) && !isEmailSignatureSeparator(diffstr[i])) {
        throw new Error("Hunk at line " + (chunkHeaderIndex + 1) + " has more lines than expected (expected " + hunk.oldLines + " old lines and " + hunk.newLines + " new lines)");
      }
      return hunk;
    }
    while (i < diffstr.length) {
      parseIndex();
    }
    return list;
  }

  // node_modules/diff/libesm/util/distance-iterator.js
  function* distance_iterator_default(start, minLine, maxLine) {
    if (minLine > maxLine) {
      return;
    }
    if (start < minLine) {
      start = minLine;
    }
    if (start > maxLine) {
      start = maxLine;
    }
    yield start;
    for (let distance = 1; start - distance >= minLine || start + distance <= maxLine; distance++) {
      if (start + distance <= maxLine) {
        yield start + distance;
      }
      if (start - distance >= minLine) {
        yield start - distance;
      }
    }
  }

  // node_modules/diff/libesm/patch/apply.js
  function applyPatch(source, patch, options = {}) {
    let patches;
    if (typeof patch === "string") {
      patches = parsePatch(patch);
    } else if (Array.isArray(patch)) {
      patches = patch;
    } else {
      patches = [patch];
    }
    if (patches.length > 1) {
      throw new Error("applyPatch only works with a single input.");
    }
    if (patches.length == 0) {
      patches = [{
        oldFileName: void 0,
        newFileName: void 0,
        oldHeader: void 0,
        newHeader: void 0,
        hunks: []
      }];
    }
    return applyStructuredPatch(source, patches[0], options);
  }
  function applyStructuredPatch(source, patch, options = {}) {
    if (options.autoConvertLineEndings || options.autoConvertLineEndings == null) {
      if (hasOnlyWinLineEndings(source) && isUnix(patch)) {
        patch = unixToWin(patch);
      } else if (hasOnlyUnixLineEndings(source) && isWin(patch)) {
        patch = winToUnix(patch);
      }
    }
    const lines = source.split("\n"), hunks = patch.hunks, compareLine = options.compareLine || ((lineNumber, line, operation, patchContent) => line === patchContent), fuzzFactor = options.fuzzFactor || 0;
    let minLine = 0;
    if (fuzzFactor < 0 || !Number.isInteger(fuzzFactor)) {
      throw new Error("fuzzFactor must be a non-negative integer");
    }
    if (!hunks.length) {
      return source;
    }
    let prevLine = "", newNoNlAtEof = false, oldNoNlAtEof = false;
    for (let i = 0; i < hunks[hunks.length - 1].lines.length; i++) {
      const line = hunks[hunks.length - 1].lines[i];
      if (line[0] == "\\") {
        if (prevLine[0] == "+") {
          newNoNlAtEof = true;
        } else if (prevLine[0] == "-") {
          oldNoNlAtEof = true;
        } else {
          newNoNlAtEof = true;
          oldNoNlAtEof = true;
        }
      }
      prevLine = line;
    }
    const sourceHadNlAtEof = lines[lines.length - 1] == "";
    if (!fuzzFactor) {
      if (oldNoNlAtEof && sourceHadNlAtEof) {
        return false;
      }
      if (!oldNoNlAtEof && newNoNlAtEof && !sourceHadNlAtEof) {
        return false;
      }
    }
    if (sourceHadNlAtEof) {
      lines.pop();
    }
    const addNewlineAtEofAfterFinishingHunks = (
      // Condition 1: Patch tells us to add a NL at EOF
      oldNoNlAtEof && !newNoNlAtEof || // Condition 2: We had a NL at EOF already, and no reason to remove it
      sourceHadNlAtEof && oldNoNlAtEof == newNoNlAtEof
    );
    let failedHunkMatches;
    function applyHunk(hunkLines, toPos, maxErrors, hunkLinesI = 0, lastContextLineMatched = true, patchedLines = [], patchedLinesLength = 0) {
      const stateKey = `${toPos},${hunkLinesI},${lastContextLineMatched}`, failureMaxErrors = failedHunkMatches.get(stateKey);
      if (failureMaxErrors !== void 0 && failureMaxErrors >= maxErrors) {
        return null;
      }
      const result = _applyHunk(hunkLines, toPos, maxErrors, hunkLinesI, lastContextLineMatched, patchedLines, patchedLinesLength);
      if (!result) {
        failedHunkMatches.set(stateKey, maxErrors);
      }
      return result;
    }
    function _applyHunk(hunkLines, toPos, maxErrors, hunkLinesI, lastContextLineMatched, patchedLines, patchedLinesLength) {
      var _a;
      let nConsecutiveOldContextLines = 0;
      let nextContextLineMustMatch = false;
      for (; hunkLinesI < hunkLines.length; hunkLinesI++) {
        const hunkLine = hunkLines[hunkLinesI], isUnprefixedBlankLine = hunkLine === "" || hunkLine === "\r", operation = isUnprefixedBlankLine ? " " : hunkLine[0], content = isUnprefixedBlankLine ? hunkLine : hunkLine.substr(1), sourceLine = lines[toPos];
        if (operation === "-") {
          if (sourceLine !== void 0 && compareLine(toPos + 1, sourceLine, operation, content)) {
            toPos++;
            nConsecutiveOldContextLines = 0;
          } else {
            if (!maxErrors || sourceLine === void 0) {
              return null;
            }
            patchedLines[patchedLinesLength] = sourceLine;
            return applyHunk(hunkLines, toPos + 1, maxErrors - 1, hunkLinesI, false, patchedLines, patchedLinesLength + 1);
          }
        }
        if (operation === "+") {
          if (!lastContextLineMatched) {
            return null;
          }
          patchedLines[patchedLinesLength] = content;
          patchedLinesLength++;
          nConsecutiveOldContextLines = 0;
          nextContextLineMustMatch = true;
        }
        if (operation === " ") {
          nConsecutiveOldContextLines++;
          patchedLines[patchedLinesLength] = sourceLine;
          if (sourceLine !== void 0 && compareLine(toPos + 1, sourceLine, operation, content)) {
            if (!fuzzFactor && ((_a = hunkLines[hunkLinesI + 1]) === null || _a === void 0 ? void 0 : _a[0]) === "\\" && toPos !== lines.length - 1) {
              return null;
            }
            patchedLinesLength++;
            lastContextLineMatched = true;
            nextContextLineMustMatch = false;
            toPos++;
          } else {
            if (nextContextLineMustMatch || !maxErrors) {
              return null;
            }
            return sourceLine !== void 0 && (applyHunk(hunkLines, toPos + 1, maxErrors - 1, hunkLinesI + 1, false, patchedLines, patchedLinesLength + 1) || applyHunk(hunkLines, toPos + 1, maxErrors - 1, hunkLinesI, false, patchedLines, patchedLinesLength + 1)) || applyHunk(hunkLines, toPos, maxErrors - 1, hunkLinesI + 1, false, patchedLines, patchedLinesLength);
          }
        }
      }
      patchedLinesLength -= nConsecutiveOldContextLines;
      toPos -= nConsecutiveOldContextLines;
      patchedLines.length = patchedLinesLength;
      return {
        patchedLines,
        oldLineLastI: toPos - 1
      };
    }
    const resultLines = [];
    let prevHunkOffset = 0;
    for (let i = 0; i < hunks.length; i++) {
      const hunk = hunks[i];
      failedHunkMatches = /* @__PURE__ */ new Map();
      let hunkResult;
      const maxLine = lines.length - hunk.oldLines + fuzzFactor;
      let toPos;
      for (let maxErrors = 0; maxErrors <= fuzzFactor; maxErrors++) {
        let fitStart = hunk.oldStart + prevHunkOffset - 1;
        fitStart = Math.min(fitStart, lines.length - hunk.oldLines);
        for (toPos of distance_iterator_default(fitStart, minLine, maxLine)) {
          hunkResult = applyHunk(hunk.lines, toPos, maxErrors);
          if (hunkResult) {
            break;
          }
        }
        if (hunkResult) {
          break;
        }
      }
      if (!hunkResult) {
        return false;
      }
      for (let i2 = minLine; i2 < toPos; i2++) {
        resultLines.push(lines[i2]);
      }
      for (let i2 = 0; i2 < hunkResult.patchedLines.length; i2++) {
        const line = hunkResult.patchedLines[i2];
        resultLines.push(line);
      }
      minLine = hunkResult.oldLineLastI + 1;
      prevHunkOffset = toPos + 1 - hunk.oldStart;
    }
    for (let i = minLine; i < lines.length; i++) {
      resultLines.push(lines[i]);
    }
    if (addNewlineAtEofAfterFinishingHunks) {
      resultLines.push("");
    }
    return resultLines.join("\n");
  }
  function applyPatches(uniDiff, options) {
    const spDiff = typeof uniDiff === "string" ? parsePatch(uniDiff) : uniDiff;
    let currentIndex = 0;
    function process() {
      while (true) {
        if (currentIndex >= spDiff.length) {
          return options.complete();
        }
        const index = spDiff[currentIndex++];
        let synchronous = true;
        let completedSynchronously = false;
        options.loadFile(index, function(err, data) {
          if (err) {
            return options.complete(err);
          }
          const updatedContent = applyPatch(data, index, options);
          options.patched(index, updatedContent, function(err2) {
            if (err2) {
              return options.complete(err2);
            }
            if (synchronous) {
              completedSynchronously = true;
            } else {
              process();
            }
          });
        });
        if (!completedSynchronously) {
          synchronous = false;
          return;
        }
      }
    }
    process();
  }

  // node_modules/diff/libesm/patch/reverse.js
  function swapPrefix(fileName) {
    if (fileName === void 0 || fileName === "/dev/null") {
      return fileName;
    }
    if (fileName.startsWith("a/")) {
      return "b/" + fileName.slice(2);
    }
    if (fileName.startsWith("b/")) {
      return "a/" + fileName.slice(2);
    }
    return fileName;
  }
  function reversePatch(structuredPatch2) {
    if (Array.isArray(structuredPatch2)) {
      return structuredPatch2.map((patch) => reversePatch(patch)).reverse();
    }
    const reversed = {
      ...structuredPatch2,
      oldFileName: structuredPatch2.isGit ? swapPrefix(structuredPatch2.newFileName) : structuredPatch2.newFileName,
      oldHeader: structuredPatch2.newHeader,
      newFileName: structuredPatch2.isGit ? swapPrefix(structuredPatch2.oldFileName) : structuredPatch2.oldFileName,
      newHeader: structuredPatch2.oldHeader,
      oldMode: structuredPatch2.newMode,
      newMode: structuredPatch2.oldMode,
      isCreate: structuredPatch2.isDelete,
      isDelete: structuredPatch2.isCreate,
      hunks: structuredPatch2.hunks.map((hunk) => {
        return {
          oldLines: hunk.newLines,
          oldStart: hunk.newStart,
          newLines: hunk.oldLines,
          newStart: hunk.oldStart,
          lines: hunk.lines.map((l) => {
            if (l.startsWith("-")) {
              return `+${l.slice(1)}`;
            }
            if (l.startsWith("+")) {
              return `-${l.slice(1)}`;
            }
            return l;
          })
        };
      })
    };
    if (structuredPatch2.isCopy) {
      reversed.newFileName = "/dev/null";
      reversed.newHeader = void 0;
      reversed.isDelete = true;
      delete reversed.isCreate;
      delete reversed.isCopy;
      delete reversed.isRename;
      reversed.hunks = [];
    }
    return reversed;
  }

  // node_modules/diff/libesm/patch/create.js
  function needsQuoting(s) {
    if (s.startsWith(" ") || s.endsWith(" ")) {
      return true;
    }
    for (let i = 0; i < s.length; i++) {
      if (s[i] < " " || s[i] > "~" || s[i] === '"' || s[i] === "\\") {
        return true;
      }
    }
    return false;
  }
  function quoteFileNameIfNeeded(s) {
    if (!needsQuoting(s)) {
      return s;
    }
    let result = '"';
    const bytes = new TextEncoder().encode(s);
    let i = 0;
    while (i < bytes.length) {
      const b = bytes[i];
      if (b === 7) {
        result += "\\a";
      } else if (b === 8) {
        result += "\\b";
      } else if (b === 9) {
        result += "\\t";
      } else if (b === 10) {
        result += "\\n";
      } else if (b === 11) {
        result += "\\v";
      } else if (b === 12) {
        result += "\\f";
      } else if (b === 13) {
        result += "\\r";
      } else if (b === 34) {
        result += '\\"';
      } else if (b === 92) {
        result += "\\\\";
      } else if (b >= 32 && b <= 126) {
        result += String.fromCharCode(b);
      } else {
        result += "\\" + b.toString(8).padStart(3, "0");
      }
      i++;
    }
    result += '"';
    return result;
  }
  var INCLUDE_HEADERS = {
    includeIndex: true,
    includeUnderline: true,
    includeFileHeaders: true
  };
  var FILE_HEADERS_ONLY = {
    includeIndex: false,
    includeUnderline: false,
    includeFileHeaders: true
  };
  var OMIT_HEADERS = {
    includeIndex: false,
    includeUnderline: false,
    includeFileHeaders: false
  };
  function structuredPatch(oldFileName, newFileName, oldStr, newStr, oldHeader, newHeader, options) {
    let optionsObj;
    if (!options) {
      optionsObj = {};
    } else if (typeof options === "function") {
      optionsObj = { callback: options };
    } else {
      optionsObj = options;
    }
    const { context = 4 } = optionsObj;
    if (optionsObj.newlineIsToken) {
      throw new Error("newlineIsToken may not be used with patch-generation functions, only with diffing functions");
    }
    if (!optionsObj.callback) {
      return diffLinesResultToPatch(diffLines(oldStr, newStr, optionsObj));
    } else {
      const { callback } = optionsObj;
      diffLines(oldStr, newStr, {
        ...optionsObj,
        callback: (diff) => {
          const patch = diffLinesResultToPatch(diff);
          callback(patch);
        }
      });
    }
    function diffLinesResultToPatch(diff) {
      if (!diff) {
        return;
      }
      diff.push({ value: "", lines: [] });
      function contextLines(lines) {
        return lines.map(function(entry) {
          return " " + entry;
        });
      }
      const hunks = [];
      let oldRangeStart = 0, newRangeStart = 0, curRange = [], oldLine = 1, newLine = 1;
      for (let i = 0; i < diff.length; i++) {
        const current = diff[i], lines = current.lines || splitLines(current.value);
        current.lines = lines;
        if (current.added || current.removed) {
          if (!oldRangeStart) {
            const prev = diff[i - 1];
            oldRangeStart = oldLine;
            newRangeStart = newLine;
            if (prev) {
              curRange = context > 0 ? contextLines(prev.lines.slice(-context)) : [];
              oldRangeStart -= curRange.length;
              newRangeStart -= curRange.length;
            }
          }
          for (const line of lines) {
            curRange.push((current.added ? "+" : "-") + line);
          }
          if (current.added) {
            newLine += lines.length;
          } else {
            oldLine += lines.length;
          }
        } else {
          if (oldRangeStart) {
            if (lines.length <= context * 2 && i < diff.length - 2) {
              for (const line of contextLines(lines)) {
                curRange.push(line);
              }
            } else {
              const contextSize = Math.min(lines.length, context);
              for (const line of contextLines(lines.slice(0, contextSize))) {
                curRange.push(line);
              }
              const hunk = {
                oldStart: oldRangeStart,
                oldLines: oldLine - oldRangeStart + contextSize,
                newStart: newRangeStart,
                newLines: newLine - newRangeStart + contextSize,
                lines: curRange
              };
              hunks.push(hunk);
              oldRangeStart = 0;
              newRangeStart = 0;
              curRange = [];
            }
          }
          oldLine += lines.length;
          newLine += lines.length;
        }
      }
      for (const hunk of hunks) {
        for (let i = 0; i < hunk.lines.length; i++) {
          if (hunk.lines[i].endsWith("\n")) {
            hunk.lines[i] = hunk.lines[i].slice(0, -1);
          } else {
            hunk.lines.splice(i + 1, 0, "\\ No newline at end of file");
            i++;
          }
        }
      }
      return {
        oldFileName,
        newFileName,
        oldHeader,
        newHeader,
        hunks
      };
    }
  }
  function formatPatch(patch, headerOptions) {
    var _a, _b, _c, _d, _e, _f;
    if (!headerOptions) {
      headerOptions = INCLUDE_HEADERS;
    }
    if (Array.isArray(patch)) {
      if (patch.length > 1 && !headerOptions.includeFileHeaders && !patch.every((p) => p.isGit)) {
        throw new Error("Cannot omit file headers on a multi-file patch. (The result would be unparseable; how would a tool trying to apply the patch know which changes are to which file?)");
      }
      return patch.map((p) => formatPatch(p, headerOptions)).join("\n");
    }
    const ret = [];
    if (patch.isGit) {
      headerOptions = INCLUDE_HEADERS;
      if (!patch.oldFileName) {
        throw new Error("oldFileName must be specified for Git patches");
      }
      if (!patch.newFileName) {
        throw new Error("newFileName must be specified for Git patches");
      }
      let gitOldName = patch.oldFileName;
      let gitNewName = patch.newFileName;
      if (patch.isCreate && gitOldName === "/dev/null") {
        gitOldName = gitNewName.replace(/^b\//, "a/");
      } else if (patch.isDelete && gitNewName === "/dev/null") {
        gitNewName = gitOldName.replace(/^a\//, "b/");
      }
      ret.push("diff --git " + quoteFileNameIfNeeded(gitOldName) + " " + quoteFileNameIfNeeded(gitNewName));
      if (patch.isDelete) {
        ret.push("deleted file mode " + ((_a = patch.oldMode) !== null && _a !== void 0 ? _a : "100644"));
      }
      if (patch.isCreate) {
        ret.push("new file mode " + ((_b = patch.newMode) !== null && _b !== void 0 ? _b : "100644"));
      }
      if (patch.oldMode && patch.newMode && !patch.isDelete && !patch.isCreate) {
        ret.push("old mode " + patch.oldMode);
        ret.push("new mode " + patch.newMode);
      }
      if (patch.isRename) {
        ret.push("rename from " + quoteFileNameIfNeeded(((_c = patch.oldFileName) !== null && _c !== void 0 ? _c : "").replace(/^a\//, "")));
        ret.push("rename to " + quoteFileNameIfNeeded(((_d = patch.newFileName) !== null && _d !== void 0 ? _d : "").replace(/^b\//, "")));
      }
      if (patch.isCopy) {
        ret.push("copy from " + quoteFileNameIfNeeded(((_e = patch.oldFileName) !== null && _e !== void 0 ? _e : "").replace(/^a\//, "")));
        ret.push("copy to " + quoteFileNameIfNeeded(((_f = patch.newFileName) !== null && _f !== void 0 ? _f : "").replace(/^b\//, "")));
      }
      if (patch.isBinary) {
        const oldName = patch.isCreate ? "/dev/null" : patch.oldFileName;
        const newName = patch.isDelete ? "/dev/null" : patch.newFileName;
        ret.push("Binary files " + quoteFileNameIfNeeded(oldName) + " and " + quoteFileNameIfNeeded(newName) + " differ");
      }
    } else {
      if (headerOptions.includeIndex && patch.oldFileName == patch.newFileName && patch.oldFileName !== void 0) {
        ret.push("Index: " + quoteFileNameIfNeeded(patch.oldFileName));
      }
      if (headerOptions.includeUnderline) {
        ret.push("===================================================================");
      }
    }
    const hasHunks = patch.hunks.length > 0;
    if (headerOptions.includeFileHeaders && patch.oldFileName !== void 0 && patch.newFileName !== void 0 && (!patch.isGit || hasHunks)) {
      ret.push("--- " + quoteFileNameIfNeeded(patch.oldFileName) + (patch.oldHeader ? "	" + patch.oldHeader : ""));
      ret.push("+++ " + quoteFileNameIfNeeded(patch.newFileName) + (patch.newHeader ? "	" + patch.newHeader : ""));
    }
    for (let i = 0; i < patch.hunks.length; i++) {
      const hunk = patch.hunks[i];
      const oldStart = hunk.oldLines === 0 ? hunk.oldStart - 1 : hunk.oldStart;
      const newStart = hunk.newLines === 0 ? hunk.newStart - 1 : hunk.newStart;
      ret.push("@@ -" + oldStart + "," + hunk.oldLines + " +" + newStart + "," + hunk.newLines + " @@");
      for (const line of hunk.lines) {
        ret.push(line);
      }
    }
    return ret.join("\n") + "\n";
  }
  function createTwoFilesPatch(oldFileName, newFileName, oldStr, newStr, oldHeader, newHeader, options) {
    if (typeof options === "function") {
      options = { callback: options };
    }
    if (!(options === null || options === void 0 ? void 0 : options.callback)) {
      const patchObj = structuredPatch(oldFileName, newFileName, oldStr, newStr, oldHeader, newHeader, options);
      if (!patchObj) {
        return;
      }
      return formatPatch(patchObj, options === null || options === void 0 ? void 0 : options.headerOptions);
    } else {
      const { callback } = options;
      structuredPatch(oldFileName, newFileName, oldStr, newStr, oldHeader, newHeader, {
        ...options,
        callback: (patchObj) => {
          if (!patchObj) {
            callback(void 0);
          } else {
            callback(formatPatch(patchObj, options.headerOptions));
          }
        }
      });
    }
  }
  function createPatch(fileName, oldStr, newStr, oldHeader, newHeader, options) {
    return createTwoFilesPatch(fileName, fileName, oldStr, newStr, oldHeader, newHeader, options);
  }
  function splitLines(text) {
    const hasTrailingNl = text.endsWith("\n");
    const result = text.split("\n").map((line) => line + "\n");
    if (hasTrailingNl) {
      result.pop();
    } else {
      result.push(result.pop().slice(0, -1));
    }
    return result;
  }

  // node_modules/diff/libesm/convert/dmp.js
  function convertChangesToDMP(changes) {
    const ret = [];
    let change, operation;
    for (let i = 0; i < changes.length; i++) {
      change = changes[i];
      if (change.added) {
        operation = 1;
      } else if (change.removed) {
        operation = -1;
      } else {
        operation = 0;
      }
      ret.push([operation, change.value]);
    }
    return ret;
  }

  // node_modules/diff/libesm/convert/xml.js
  function convertChangesToXML(changes) {
    const ret = [];
    for (let i = 0; i < changes.length; i++) {
      const change = changes[i];
      if (change.added) {
        ret.push("<ins>");
      } else if (change.removed) {
        ret.push("<del>");
      }
      ret.push(escapeHTML(change.value));
      if (change.added) {
        ret.push("</ins>");
      } else if (change.removed) {
        ret.push("</del>");
      }
    }
    return ret.join("");
  }
  function escapeHTML(s) {
    let n = s;
    n = n.replace(/&/g, "&amp;");
    n = n.replace(/</g, "&lt;");
    n = n.replace(/>/g, "&gt;");
    n = n.replace(/"/g, "&quot;");
    return n;
  }
  return __toCommonJS(index_exports);
})();

if(typeof module!=='undefined'&&module.exports)module.exports=Diff
