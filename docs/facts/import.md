<!--
Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
SPDX-License-Identifier: MIT
-->

# Import: mode, safe reading, profile, graph, calls, findings, limits

Facts about the import of a process model file of FORMAT version 3 into
`dcr-engine` (stage V1, part 1: without guards). Format: `docs/facts/README.md`.
FORMAT, the model concept (M) and the fork specification are documents of the
Kumbuka specification at commit `70fd4bf47ab1abaadacff68ea2e2041ba6579d05`; the
files this import reads its names and counts from (`process-model-file-1.xsd`,
`process-model-k-1.xsd`, `check.py`) are byte-identical there and at
`4452b70659258ea058026b09c6d2207b45488881`, the commit the corpus was measured at (I12).

Unless a fact names another, **Commit** is
`8c006e06f32060b95a133afc467a01cb0f8fd923`.

## I1 Entry point

- **Statement:** `importProcessModel(xml: string | Uint8Array, limits?: Partial<Limits>, options?)`,
  exported from `dcr-engine/index.ts`, returns a promise of either
  `{ ok: true, mode: "kumbuka", graph: KumbukaGraph, warnings }`,
  `{ ok: true, mode: "upstream", graph: DCRGraphS, warnings }` or
  `{ ok: false, mode, findings }`. A finding has `rule` (I11), `message` (which
  starts with the rule), and where known `limit`, `line`, `column` and `element`.
  The function is asynchronous because the upstream path (I3) is.
- **Source:** `dcr-engine/src/kumbuka/importProcessModel.ts`, `importProcessModel`;
  `dcr-engine/src/kumbuka/types.ts`, `ImportResult`, `Finding`. Tests: every file
  of `dcr-engine/test/kumbuka/`.
- **Spec:** order of stage V1.1, "Einstieg".

## I2 The root decides the mode

- **Statement:** The mode is decided once, from the namespace declarations on the
  start tag of the root element, before anything else is read. A declaration
  (with any prefix, or as the default namespace) of `urn:kumbuka:process-model:1`
  makes the document a Kumbuka model, and so does a declaration of any other URI
  that starts with `urn:kumbuka:process-model:` (`:2`, `:0`, `:1.1`, ...): such a
  document is refused by the strict reading (I4) with `10c-namespace`, whose
  message names the URI (I2a). Else the graph goes the upstream
  path (I3), whatever `k:` attributes or declarations stand below the root. To
  find the root, bytes are decoded leniently (a byte order mark of UTF-32 or
  UTF-16, or a leading `<` followed or preceded by NUL, selects that encoding;
  otherwise UTF-8 with replacement), and the prolog is skipped (XML declaration,
  processing instructions, comments, a document type declaration with its internal
  subset). There is no mixed mode. A graph in upstream mode whose relations name an
  `expressionId` gets the warning `upstream-guards-dropped`; its graph is unchanged.
- **Source:** `dcr-engine/src/kumbuka/importProcessModel.ts`, `decideMode`;
  `dcr-engine/src/kumbuka/rootSniff.ts`, `scanProlog`, `decodeLeniently`. Tests:
  `test/kumbuka/mode.test.ts` (`:1`, `:2`, `:0`, `:1.1`, another prefix, default
  namespace, no declaration, `k:` attributes below the root with and without a
  declaration below the root); `test/kumbuka/probes.test.ts` (red probe of `:2`).
- **Spec:** FORMAT 2, 10d; fork specification section 1; operator decision E-M4
  (2026-12-19). The refusal of another version uses the rule `10c-namespace`, the
  rule `check.py` and the corpus (`reading-root-namespace-*.expected.json`) give
  it, because FORMAT 2 places it in 10c ("A reader refuses a namespace it does
  not know (10c)").
- **Commit:** `b2ad8812dc9beb4807bb65fcc396247b88ddbc0e` (the refusal of another version moved from the mode decision to the strict reading).

## I2a The mode decision steps over a document type declaration and reads the namespace value as parsed

- **Statement:** To find the root, a document type declaration is stepped over
  with its literals in quotes and, in its internal subset, with its comments and
  processing instructions: no `[`, `]`, quote or `>` inside them ends the
  declaration or the subset. When the declaration cannot be stepped over (an
  unterminated literal, comment or processing instruction), a declaration of a URI
  `urn:kumbuka:process-model:...` anywhere in the document decides for the Kumbuka
  mode, whose reading refuses the declaration with `10c-doctype` (I4). So every
  document whose root declares the Kumbuka namespace and that carries a document
  type declaration is refused with `10c-doctype`. To decide the mode, the value of
  a namespace declaration on the root is read as a parser reads it: character
  references and the five predefined entities resolved, a literal tab, line feed
  or carriage return read as a space (XML 1.0, 3.3.3); a reference that does not
  resolve (a malformed one such as `&#xZZ;`, one above U+10FFFF, another entity) is
  left as written. Every value that then starts with `urn:kumbuka:process-model:`
  decides for the Kumbuka mode; the mode decision refuses nothing itself. What the
  value is, is decided by the strict reading on the value `sax` gives, as
  `check.py` decides on `root.nsmap` after parsing: exactly
  `urn:kumbuka:process-model:1` (written `1`, `&#x31;` or `&#49;`) is version 1;
  another version (`:2`, `&#x32;`, `:0`, `:1.1`) is `10c-namespace`; a reference no
  XML 1.0 parser accepts (`&#xZZ;`, `&#0;`, `&#xD800;`, `&#x110000;`) is
  `10c-syntax` ("Invalid character entity" of `sax`).
- **Source:** `dcr-engine/src/kumbuka/rootSniff.ts`, `endOfDeclaration`,
  `attributeValue`, `scanProlog`; `dcr-engine/src/kumbuka/importProcessModel.ts`,
  `decideMode`. Tests: `test/kumbuka/reading-references.test.ts`, "a document
  type declaration does not falsify the mode" (a comment with `[`, `]`, `]>` and an
  apostrophe, entity values with `[` and `]>` in quotes, processing instructions
  with `[` and `]>`, a system literal with `]>`, an unterminated literal) and
  "character references in the namespace value of the root" (`&#x31;`, `&#49;`
  accepted; `&#xZZ;`, `&#0;`, `&#xD800;`, `&#x110000;` refused with `10c-syntax`;
  `&#x32;` refused with `10c-namespace`).
- **Spec:** FORMAT 2, 10c, 10d; `check.py` compares the parsed `root.nsmap` and
  refuses a document type declaration after parsing.
- **Commit:** `974f23cc540477c086886a2e62ce559aa82d412f`; the decision by the strict reading `b2ad8812dc9beb4807bb65fcc396247b88ddbc0e`.

## I3 The upstream path is the unchanged path of dcr-js

- **Statement:** In upstream mode the text goes through
  `modeler/lib/DCRPortalConverter` (portal XML to dcr-js XML), the dcr-js moddle
  of `modeler/lib/moddle` and `moddleToDCR` of `dcr-engine/src/graphConversion.ts`,
  with an element registry rebuilt from the business objects (one shape per board
  element with `id`, `type`, `businessObject`, `children`) as the diagram-js
  importer of the app fills it. The two modeler modules are loaded by dynamic
  import from the `modeler` workspace; no file of `modeler/` or `app/` is changed.
  The converter logs and swallows its own errors and returns `undefined`; the
  import then refuses with `upstream-import`. The upstream function can be
  replaced per call (`options.upstream`).
- **Source:** `dcr-engine/src/kumbuka/upstreamPath.ts`, `upstreamImport`,
  `elementRegistry`. Test: `test/kumbuka/mode.test.ts` compares the result of the
  import with a separate transcription of the same path inside the test
  (`upstreamReference`), for a portal graph with a guard and a sub-process, for the
  same graph with `k:` attributes and the declaration on a child, and with no
  declaration at all; and the latter two with the first.
- **Spec:** M 11.1; fork specification section 1 ("imports as upstream does").

## I4 Safe reading of a Kumbuka model

- **Statement:** A Kumbuka model is read in this order, each check refusing at once
  with the first word of the message `check.py` gives: size above `max-bytes`
  (`10c-limit`); a byte order mark of UTF-16 or UTF-32 or a NUL byte (`10c-utf8`);
  after an optional UTF-8 byte order mark, bytes that are not well-formed UTF-8
  (`10c-utf8`, with the byte offset); text not in NFC (`10c-nfc`); a character of
  U+0080 to U+009F, U+061C, U+200B, U+200E, U+200F, U+202A to U+202E, U+2060,
  U+2066 to U+2069, U+FEFF (`10c-chars`, with code point and position); an XML
  declaration with a version other than `1.0` (`10c-version`) or an encoding other
  than `UTF-8`/`utf8` in any case (`10c-utf8`); a document type declaration in the
  prolog (`10c-doctype`, found on the text before the parser runs); a document that
  is not well-formed XML with namespaces (`10c-syntax`), among it a start tag
  with the same attribute name twice (XML 1.0, "Unique Att Spec") or with two
  attributes of the same namespace name and local name under different prefixes
  (Namespaces in XML 1.0, 6.3), each refused with line and column of the tag;
  `sax` lets both through in its namespace mode, so `parseChecked` checks them
  itself, in one pass over the attributes of each tag. Then all limits but the
  size (I6) and the namespace rules are checked and every violation is reported
  (`10c-limit`, `10c-namespace`): the declarations of the whole document must be
  exactly one, `xmlns:k="urn:kumbuka:process-model:1"`, on the root; a declaration
  below the root that changes a binding, an element of a namespace other than none
  and Kumbuka, and an attribute of such a namespace (`xsi:*`, `xml:*`, XInclude
  included) are refused. A string input is encoded as UTF-8 first; a lone
  surrogate in it is `10c-utf8`.
- **Source:** `dcr-engine/src/kumbuka/safeRead.ts`, `readSafely`,
  `parseChecked`, `firstInvalidUtf8`. Tests: `test/kumbuka/reading.test.ts`,
  "one refused document per category"; `test/kumbuka/duplicate-attributes.test.ts`
  (an attribute name twice, `k:id` twice, `k:id` and `j:id` bound to the same
  namespace, `xmlns:k` twice: refused; `id` and `k:id` on one element: accepted).
- **Spec:** FORMAT 10c; `check.py`, `read_safely`; XML 1.0 (Fifth Edition) 3.1,
  well-formedness constraint "Unique Att Spec"; Namespaces in XML 1.0 (Third
  Edition) 6.3.
- **Deviation measured (I12):** for a document type declaration whose entities
  expand (`reading-doctype-entity-expansion.xml`) `check.py` reports `10c-syntax`
  (lxml detects the expansion while parsing, before its doctype check); the fork
  reports `10c-doctype`, because it refuses every document type declaration on the
  text before parsing, as the order prescribes for a parser that processes a
  declaration silently. Both refuse.

## I4a Character references hide no refused character and no text outside NFC

- **Statement:** Besides the checks on the written text (I4), `10c-chars` and
  `10c-nfc` are checked on every attribute value (namespace declarations
  included) and every text as the parser resolved them: character references and
  the predefined entities resolved, the text around comments and processing
  instructions joined as for `max-text` (I6), CDATA sections part of the text. A
  refused character or a sequence outside NFC written as references
  (`title="Pru&#x85;efung"`, `Pr&#x75;&#x308;efung`) refuses the model with the
  same rules, the message naming the attribute or the element of the text. These
  findings are reported together with those of the limits and namespaces.
- **Source:** `dcr-engine/src/kumbuka/safeRead.ts`, `parseChecked` (`resolved`).
  Tests: `test/kumbuka/reading-references.test.ts`, "character references do not
  hide refused characters or text outside NFC" (a C1 control, a bidirectional
  control and U+200B each as a reference in an attribute value and in a text, a
  decomposed sequence by references in both, a decomposed sequence across a
  comment, references to permitted characters accepted).
- **Spec:** FORMAT 10c ("anywhere in the text"), 10 (G-7: what a character
  reference hides in the written form is refused).
- **Commit:** `974f23cc540477c086886a2e62ce559aa82d412f`.

## I5 The parser resolves no entity, loads no DTD and fetches nothing

- **Statement:** The parser is `sax` (already in the dependencies of `dcr-engine`)
  in strict mode with namespaces, positions and `strictEntities: true`: it knows
  the five entities of XML only. Without that option `sax` resolves the entities of
  HTML (`&copy;`, `&nbsp;`, ...). `sax` never reads entity declarations of an
  internal subset and does no I/O: a document type declaration is only an event.
  An entity reference other than the five is a syntax error.
- **Source:** `dcr-engine/src/kumbuka/safeRead.ts`, `createParser`. Tests:
  `test/kumbuka/reading.test.ts`, "the parser resolves no entity" (HTML entities
  refused, an entity of an internal subset and a nested expansion not expanded, an
  external entity not resolved, an external DTD only an event).
- **Spec:** FORMAT 10c; order of V1.1, "Parser".

## I6 The limits and how each is counted

- **Statement:** The defaults are those of `check.py` (`LIMITS`); each can be
  overridden per call, an unknown name or a value that is no non-negative integer
  throws. The limits are counted as `check.py` counts them, with the one exception
  of `max-text`:

  | Limit | Default | Counted |
  |---|---|---|
  | `max-bytes` | 4194304 | bytes of the input, a byte order mark included |
  | `max-depth` | 64 | depth of the deepest element, the root at 1, elements only |
  | `max-events` | 5000 | elements `event` of no namespace with an ancestor `events` (definitions, not the references of the marking), in the whole document |
  | `max-embedded` | 64 | elements `k:model` |
  | `max-attribute` | 4096 | code points of an attribute value, per attribute, namespace declarations not counted |
  | `max-text` | 16384 | code points of a text: the character data between two tags, comments and processing instructions removed and the text around them joined; a text of blanks, tabs and line breaks only is not counted |
  | `max-variables` | 2000 | elements `variable` whose parent is `variables` |
  | `max-relations` | 50000 | elements whose grandparent is `constraints` |
  | `max-span` | 1000000 | `k:max - k:min + 1` of every `variable` with two integer bounds, and the `k:max` of every `subProcess` |

  `max-text` follows the wording of FORMAT 10c ("a comment inside a computation
  splits nothing"): `check.py` at the measured commit counts `el.text` only, the
  text before an element's first child, which a comment cuts. The limit names are
  in the finding (`limit`) and the message.
- **Source:** `dcr-engine/src/kumbuka/limits.ts`, `DEFAULT_LIMITS`,
  `resolveLimits`; `dcr-engine/src/kumbuka/safeRead.ts`, `parseChecked`. Tests:
  `test/kumbuka/reading.test.ts`, "the limits, at and above": per limit one
  document exactly at the limit, accepted, and one above, refused with the limit;
  the defaults; an override per call.
- **Spec:** FORMAT 10c; `check.py`, `LIMITS`, `read_safely`; operator decision of
  2026-12-20 (limits are recommendations, set per installation, taken per call).

## I7 The profile of the portal format

- **Statement:** A Kumbuka model is checked against a table of names per place
  (child elements, allowed and required attributes) taken from
  `process-model-file-1.xsd` and `process-model-k-1.xsd`: the root `dcrgraph`
  with `k:process`, `specification`, `runtime`, `k:admission`, `k:schedule`,
  `k:blocks`, `k:embedded`; the graph of a sub-process with `specification` and
  `runtime` only; `resources` with `events`, `subProcesses`, `labels`,
  `labelMappings`, `expressions`, `variables`, `variableAccesses`; `event` with
  `id`, `type`, `k:id`, `k:class`, `k:label` and children `custom` and `event`;
  `custom` with `visualization` (`location`, `size`) and `eventData`;
  `subProcess` with `id`, `multiInstance`, `k:id`, `k:multiplicity`, `k:max`,
  `k:spawned-by`, `k:over`, `k:element`, `k:mode` and children `custom` and
  `dcrgraph`; `expression` with `id`, `value`; `variable` with `id`, `k:name`,
  `k:domain`, `k:values`, `k:min`, `k:max`; `writeAccess` with `variableId`,
  `eventId`; `constraints` with `conditions`, `responses`, `coresponses`,
  `excludes`, `includes`, `milestones`, `updates`, `spawns`, `templateSpawns`;
  a relation with `sourceId`, `targetId`, `expressionId`, `spawnType` and
  `custom/id/@id`; `runtime/marking` with `globalStore`, `executed`, `included`,
  `pendingResponses`; `k:schedule` with `k:compute`, `k:call`, `k:clock`,
  `k:retries`; `k:call` with `event`, `process`, `version`, `sha256`;
  `k:embedded/k:model` with `process`, `version`, `sha256` and a `dcrgraph`.
  An element or attribute of the Kumbuka namespace not in the table refuses
  (`k-element`, `k-attribute`), a portal one refuses (`profile-element`,
  `profile-attribute`), a missing required attribute refuses (`profile-required`),
  a `type` other than `nesting` refuses (`profile-value`). The content of
  `k:process`, `k:admission`, `k:blocks`, `k:compute`, `k:clock`, `k:retries` and
  of the `k:inputs` and `k:outputs` of a call is read past, not checked. This is no
  XSD validation: order and number of children and the types of values are not
  checked; that is step 2 of FORMAT 14, the kernel's and `check.py`'s.
- **Source:** `dcr-engine/src/kumbuka/profile.ts`, `SPECS`, `checkProfile`.
  Tests: `test/kumbuka/profile.test.ts`.
- **Spec:** FORMAT 1, 5, 10d, 14 (step 2); XSD files above at
  `70fd4bf47ab1abaadacff68ea2e2041ba6579d05`.

## I8 The graph of a Kumbuka model

- **Statement:** The graph is a `DCRGraphS` built as `moddleToDCR` builds one from a
  portal graph, plus `kumbuka` (`KumbukaData`): atomic events and sub-processes are
  events (portal `id` as identifier); a sub-process is a `SubProcess` whose events
  are those of its graph, with `subProcessMap`; a nest is no event, its members go
  to the enclosing graph, and a relation from or to a nest stands for the relations
  from or to every member (recursively), as `moddleToDCR` resolves nestings; the
  initial marking of every graph is read into the one marking; the label of an
  event is its `k:label`, else its `k:id`; roles are not used (role `""`). Spawn
  relations are held in `kumbuka.spawnsTo`, not in the five relation maps. Every
  relation is also kept as declared, before nests are resolved, in
  `kumbuka.relations`, with `expressionId` and the text of its expression as
  `guard`, and since stage V1.2 with the parsed guard as `parsedGuard`
  (`docs/facts/guards.md` G-F6); `guardMap` is not set, the engine does not
  evaluate a guard (V2).
  A relation whose source is a sub-process is imported like any other. The
  attributes of events (`k:id`, `k:class`, `k:label`), of nests and of sub-processes
  (`k:multiplicity`, `multiInstance`, `k:max`, `k:spawned-by`, `k:over`,
  `k:element`, `k:mode`) are kept in `kumbuka.events`, `kumbuka.nests`,
  `kumbuka.subProcesses`. Identifiers of events, nests and sub-processes are unique
  per model (`graph-id-duplicate`); an expression is named within its own graph; a
  relation, expression or marking that names what the model does not hold refuses
  (`graph-reference`).
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `readModel`, `place`,
  `buildGraph`. Tests: `test/kumbuka/import-graph.test.ts`.
- **Spec:** FORMAT 5.1, 5.2, 5.4; M 4.4, 4.7.

## I9 Duplicate relations

- **Statement:** Two relations of one type between one source and one target in a
  Kumbuka model refuse the import (`relation-duplicate`), whether or not they carry
  a guard and in whichever graph of the model they stand; the fork does not merge.
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `readModel`. Tests:
  `test/kumbuka/probes.test.ts`, `test/kumbuka/import-graph.test.ts`.
- **Spec:** FORMAT 14, 5.2; M 4.6.

## I10 Calls

- **Statement:** Of `k:schedule` only the `k:call` entries are read. For each, the
  event is the atomic event whose `k:id` the entry names (`call-event-unknown`
  otherwise); the placeholder is the sub-process with `k:id` `<event>/section` and
  `k:multiplicity="section"` (`call-section-missing` otherwise), which must have no
  graph of its own (`call-section-graph`); the called model is the `k:model` of the
  root's `k:embedded` with the same `process`, `version` and `sha256`
  (`call-embedded-missing` otherwise). Its graph is placed as the graph of the
  placeholder: every identifier of the called model is prefixed with
  `<identifier of the placeholder>:` (a colon cannot occur in a portal identifier),
  its events become the events of the placeholder's `SubProcess`, its relations,
  marking and variables come with it. Calls of a called model are placed the same
  way, transitively. The digest is not checked (S15d is the kernel's and
  `check.py`'s). A call that reaches a model already being placed refuses
  (`call-cycle`), and a graph that with every call in place holds more than
  `max-events` events refuses (`call-expansion`, limit `max-events`), so that a model
  called on many paths cannot grow without bound. Every embedded model is read and
  checked (I7, I8, variables) whether called or not. Each call is kept in
  `kumbuka.calls` and at its placeholder (`kumbuka.subProcesses[...].call`).
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `readModel` (calls), `place`,
  `buildGraph`. Tests: `test/kumbuka/calls.test.ts`.
- **Spec:** FORMAT 10a, 1; fork specification section 1 (the digest is the kernel's).

## I11 Finding identifiers

- **Statement:** The rules a finding carries are stable identifiers:

  | Rule | Point of the order | Meaning |
  |---|---|---|
  | `10c-limit` | 2 | a limit of I6 exceeded; `limit` names it |
  | `10c-utf8` | 2 | not UTF-8: bytes, byte order mark, declared encoding, lone surrogate |
  | `10c-nfc` | 2 | text not in NFC |
  | `10c-chars` | 2 | a refused character |
  | `10c-version` | 2 | XML version other than 1.0 |
  | `10c-syntax` | 2 | not well-formed XML with namespaces |
  | `10c-doctype` | 2 | a document type declaration |
  | `10c-namespace` | 1, 2 | a namespace declaration, element or attribute 10c refuses; another version of the Kumbuka namespace at the root |
  | `profile-element`, `profile-attribute` | 3 | a portal element or attribute outside the profile, a root other than `dcrgraph`, an event inside an atomic event |
  | `profile-required` | 3 | a required attribute missing, a `k:model` without `dcrgraph` |
  | `profile-value` | 3 | an event `type` other than `nesting` |
  | `k-element`, `k-attribute` | 3 | a Kumbuka element or attribute the format does not know at its place |
  | `S2` | 3 | a portal id of an event, nest or sub-process that is not its k:id with every `/` written `__` (I13) |
  | `graph-id-duplicate` | 3 | an identifier of an event, nest, sub-process or variable twice in a model, an expression twice in a graph |
  | `graph-reference` | 3, 5 | a relation, expression reference or marking naming what the model does not hold |
  | `variable-domain` | 4 | a variable without a domain or with an unknown one |
  | `variable-enum-values` | 4 | an `enum` without values |
  | `variable-int-bounds` | 4 | an `int` without both bounds, with a bound that is not an integer of at most 15 digits, or with `k:min > k:max` |
  | `write-access-unknown` | 4 | a write access naming an unknown variable, or something that is no atomic event of the model |
  | `relation-duplicate` | 5 | two relations of one type between one pair |
  | `call-event-unknown`, `call-section-missing`, `call-section-graph`, `call-embedded-missing`, `call-cycle`, `call-expansion` | 6 | I10 |
  | `upstream-import` | 7 | the upstream path refused a graph without the root declaration |
  | `upstream-guards-dropped` | 7 | warning: the upstream path drops the guards of a graph without the root declaration; `expressions` names them (`guards.md` G-F10) |
  | `upstream-guards-unread` | 7 | warning of `droppedGuards`: the relations and expressions of a graph without the root declaration could not be read structurally; it reaches the caller only when the upstream import succeeds all the same (observed only with an upstream function put in through `options.upstream`); on the built-in upstream path such a document ends with `upstream-import` and no warning (`guards.md` G-F10) |
  | `G1`, `G1v`, `G1b`, `G1i`, `G1e` | V1.2 | a guard outside the subset of FORMAT 10b, one rule per part (`guards.md` G-F3) |

- **Source:** `dcr-engine/src/kumbuka/safeRead.ts`, `profile.ts`, `model.ts`,
  `importProcessModel.ts`. Tests: each rule is asserted in one of the files of
  `test/kumbuka/`.
- **Spec:** `check.py` (first word of its messages) for the rules of 10c and the
  guard rules.

## I12 Measurement over the corpus

- **Statement:** `yarn workspace dcr-engine measure-corpus <checkout> [<dir>]`
  runs the import over the files of the corpus of a checkout of the specification
  (read where they lie, never copied) and prints a table of file, expected verdict,
  observed verdict and whether they agree: `v2/hostile/reading-*.xml` (expected:
  refused with the rule and, above a limit, the limit of its `.expected.json`),
  `v2/hostile/base/*.xml`, `v2/limits/*.xml` (accepted, with the limits of its
  `.expected.json`), `format/example-*.xml` and
  `measurement/validator-2026-12/graphs/*.xml` (accepted), and with a second
  argument the documents `make_large.py` writes there. It runs with `vite-node`,
  which comes with `vitest`; it is no test and not part of CI. At the
  specification commit `4452b70659258ea058026b09c6d2207b45488881`: 83 files, 70
  agree. Not agreeing: `reading-doctype-entity-expansion.xml` (I4) and the twelve
  graphs of `measurement/validator-2026-12/graphs/`, which declare the Kumbuka
  namespace at their root and carry portal parts outside the profile of FORMAT
  version 3 (`roles`, `waypoints`, `label`, `labelMapping`, `dataType`, the
  relation attributes `description`, `filterLevel`, `groups`, `time`, the
  sub-process attributes `name`, `template`, `isRefer`, `instanceId`) and the
  attribute `k:guard`, which FORMAT version 3 does not know (FORMAT 5.2, choice
  F14); they are refused by I7.
  Since stage V1.2 the script also measures the guards: every document of
  `v2/hostile/` whose `.expected.json` names `G1`, `G1v`, `G1b`, `G1i` or `G1e`
  (expected: refused with that rule; it prints how many there are), and for every
  accepted Kumbuka model the number of guarded relations with a parsed guard;
  for `format/example-*.xml` every guard must be parsed. At the specification
  commit `e14acaa91e45094675aabe2419b71480ea13bf4e` (code at
  `827298bcaf620f20fa97ed3fbd18fd1c23a3f400`, the table unchanged at
  `a34c4d962e28de3869f3022f8846a195a13462cc`): 76 files, 63 agree; no hostile
  document names a guard rule; the three examples are accepted with 5 of 5, 3 of 3
  and 16 of 16 guards parsed; the six documents of `v2/limits/` are accepted; not
  agreeing are the thirteen named above.
- **Source:** `dcr-engine/scripts/measure-corpus.ts`; `dcr-engine/package.json`,
  script `measure-corpus`. Guard: none; a measurement.
- **Spec:** build concept section 8, stage V1; FORMAT 16.1 T3.

## I13 Identifiers from the document: S2, and records without prototype

- **Statement:** The reader checks S2 of FORMAT 14 (the Schematron rule
  `S2-identifiers` of the specification): the portal `id` of every event, nest
  and sub-process, in every graph of the model and of every embedded model, is
  its `k:id` with every `/` written `__`; otherwise the model is refused with
  `S2` and the message of check.py (`S2: portal id <id> is not k:id <k:id> with
  / written as __.`). Since identifiers of the document become keys, every
  record of the graph keyed by them (the records of `DCRGraphS` and of
  `kumbuka`) is created without prototype, the relation kinds and the profile
  (I7) look names up as own properties, and the reading takes the attributes of
  a tag as `sax` reports them one by one (its `attributes` record would swallow
  an attribute named `__proto__`). A hostile name refuses with a rule and never
  makes the import throw: a portal id `__proto__` with an unchanged `k:id`
  refuses with `S2`; an element or attribute named `constructor`, `toString`,
  `__proto__` or `hasOwnProperty` refuses with `profile-element` or
  `profile-attribute`; an event `constructor` (a valid identifier) imports like
  any other. The XSD patterns of identifiers (step 2) and S2v for variables are
  still not checked (I7).
- **Source:** `dcr-engine/src/kumbuka/model.ts`, `readModel` (`addItem`, line
  114), `emptyGraph` (line 351), line 180; `dcr-engine/src/kumbuka/profile.ts`,
  `own` (line 27); `dcr-engine/src/kumbuka/safeRead.ts`, `onattribute` (line
  218). Tests: `test/kumbuka/hostile-ids.test.ts` (lines 20, 35, 47, 64).
- **Spec:** FORMAT 14 (S2), 10b (identifiers, choice F12); `process-model-file-1.sch`,
  pattern `S2-identifiers`, at `e14acaa91e45094675aabe2419b71480ea13bf4e`.
- **Commit:** `52a758064a34770150ffb450afcf495cc5b3c9f6`.

