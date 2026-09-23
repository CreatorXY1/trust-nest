# Job 2.11 — Post-Re-Examination Correction Report

**Date:** 2026-09-24
**Scope:** Planning, architecture, repository-fact reconciliation, and documentation correction only.
**Implementation authorization:** CLOSED.
**Runtime gates:** CLOSED.
**Source-code/schema/database changes:** NONE.
**Tests executed:** NONE.
**Target:** Independent Re-Examination #2.

## 1. Final Decision

```text
JOB 2.11 POST-RE-EXAMINATION CORRECTION
→ CORRECTED — READY FOR INDEPENDENT RE-EXAMINATION #2
```

This decision means only that the planning/documentation package has been repaired for another independent examination. It is not implementation authorization, runtime verification, gate activation, or final Job 2.11 completion.

## 2. Repository Baseline

Correction work was isolated on branch `job-2.11-post-reexam-correction`, created from `main`. The repository default branch remains unchanged by this correction branch.

Repository facts inspected include `schema.sql`, seller onboarding/business repositories, product creation/editing, BuyerService order creation, OrderRepository transaction/lock behavior, OrderService logistics transition, and the Job 2.11 planning artifacts.

## 3. Business Identity Decision

The business identity blocker is resolved at the architecture/documentation level using Outcome B. The authoritative relationship is `businesses.seller_account_id`, not current OWNER membership.

Repository evidence establishes that product creation is server-scoped by seller user and that `businesses.seller_account_id` is the business resource-owner relationship. The membership model is many-to-many and mutable; it does not prove one seller-to-one business cardinality or historical membership.

The future implementation therefore requires exact-one business resolution and fails closed on zero or multiple candidates. New orders bind business identity server-side inside the existing product-locking order transaction. Historical orders without immutable or temporally authoritative business evidence remain unresolved and cannot create a Job 2.11 task.

See `Job_2.11_Delivery_Actor_Business_Identity_Architecture_Decision.md`.

## 4. Canonical Documentation Hierarchy

1. Job 2.10 Architecture.
2. `Job_2.11_Delivery_Actor_Business_Identity_Architecture_Decision.md`.
3. `Job_2.11_Delivery_Actor_Implementation_Specification_and_Technical_Design_Final_Reconciled.md`.
4. `Job_2.11_Delivery_Actor_Implementation_Plan.md`.
5. `Job_2.11_Delivery_Actor_32_Item_Issue_Ledger.md`.
6. `Job_2.11_Delivery_Actor_Post_ReExamination_Correction_Report.md`.
7. Historical/superseded Job 2.11 artifacts.

Older Final, Refined, base Technical Design, Blocker/Unknown-State Reconciliation, and Reconciliation Change Log artifacts are explicitly marked SUPERSEDED and retained only for traceability.

## 5. Correction Matrix

| Blocker | Root Cause | Correction | Governing Artifact | Repository Evidence | Remaining Dependency | Status |
|---|---|---|---|---|---|---|
|
 
B
u
s
i
n
e
s
s
 
I
d
e
n
t
i
t
y
 
p
e
r
s
i
s
t
e
n
c
e
 
|
 
E
x
t
e
r
n
a
l
 
d
e
c
i
s
i
o
n
 
o
n
l
y
 
|
 
P
e
r
s
i
s
t
e
d
 
c
a
n
o
n
i
c
a
l
 
d
e
c
i
s
i
o
n
 
|
 
J
o
b
_
2
.
1
1
_
D
e
l
i
v
e
r
y
_
A
c
t
o
r
_
B
u
s
i
n
e
s
s
_
I
d
e
n
t
i
t
y
_
A
r
c
h
i
t
e
c
t
u
r
e
_
D
e
c
i
s
i
o
n
.
m
d
 
|
 
R
e
s
o
l
v
e
d
 
a
s
 
d
o
c
u
m
e
n
t
a
t
i
o
n
;
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
r
e
m
a
i
n
s
 
r
e
q
u
i
r
e
d
.
 
|
 
P
L
A
N
 
C
O
R
R
E
C
T
E
D
 
|


|
 
S
e
l
l
e
r
→
B
u
s
i
n
e
s
s
 
a
u
t
h
o
r
i
t
y
 
|
 
O
W
N
E
R
 
m
e
m
b
e
r
s
h
i
p
 
w
a
s
 
p
r
o
p
o
s
e
d
 
w
i
t
h
o
u
t
 
c
a
r
d
i
n
a
l
i
t
y
 
p
r
o
o
f
 
|
 
b
u
s
i
n
e
s
s
e
s
.
s
e
l
l
e
r
_
a
c
c
o
u
n
t
_
i
d
,
 
e
x
a
c
t
-
o
n
e
 
f
a
i
l
-
c
l
o
s
e
d
 
|
 
s
c
h
e
m
a
.
s
q
l
;
 
S
e
l
l
e
r
O
n
b
o
a
r
d
i
n
g
R
e
p
o
s
i
t
o
r
y
;
 
S
e
l
l
e
r
S
e
r
v
i
c
e
 
|
 
C
u
r
r
e
n
t
 
D
B
 
d
o
e
s
 
n
o
t
 
e
n
f
o
r
c
e
 
e
x
a
c
t
-
o
n
e
;
 
f
u
t
u
r
e
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
m
u
s
t
 
d
e
t
e
c
t
 
0
/
>
1
.
 
|
 
I
M
P
L
E
M
E
N
T
A
T
I
O
N
 
R
E
Q
U
I
R
E
D
 
|


|
 
H
i
s
t
o
r
i
c
a
l
 
i
d
e
n
t
i
t
y
 
|
 
C
u
r
r
e
n
t
 
m
e
m
b
e
r
s
h
i
p
 
w
a
s
 
u
n
s
a
f
e
 
h
i
s
t
o
r
i
c
a
l
 
p
r
o
x
y
 
|
 
I
m
m
u
t
a
b
l
e
 
o
r
d
e
r
-
i
t
e
m
 
b
u
s
i
n
e
s
s
 
b
i
n
d
i
n
g
 
f
o
r
 
n
e
w
 
o
r
d
e
r
s
;
 
u
n
r
e
s
o
l
v
e
d
 
h
i
s
t
o
r
i
c
a
l
 
o
r
d
e
r
s
 
f
a
i
l
 
c
l
o
s
e
d
 
|
 
s
c
h
e
m
a
.
s
q
l
;
 
B
u
y
e
r
S
e
r
v
i
c
e
;
 
m
e
m
b
e
r
s
h
i
p
 
m
o
d
e
l
 
|
 
E
x
i
s
t
i
n
g
 
h
i
s
t
o
r
i
c
a
l
 
o
r
d
e
r
s
 
l
a
c
k
 
a
u
t
h
o
r
i
t
a
t
i
v
e
 
b
u
s
i
n
e
s
s
 
s
n
a
p
s
h
o
t
.
 
|
 
P
L
A
N
 
C
O
R
R
E
C
T
E
D
 
|


|
 
I
-
0
1
–
I
-
3
2
 
l
e
d
g
e
r
 
|
 
N
o
 
r
e
p
o
s
i
t
o
r
y
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
|
 
E
x
a
c
t
 
c
e
r
t
i
f
i
e
d
 
3
2
-
i
t
e
m
 
s
o
u
r
c
e
-
c
o
n
t
r
o
l
l
e
d
 
l
e
d
g
e
r
 
|
 
J
o
b
_
2
.
1
1
_
D
e
l
i
v
e
r
y
_
A
c
t
o
r
_
3
2
_
I
t
e
m
_
I
s
s
u
e
_
L
e
d
g
e
r
.
m
d
 
|
 
R
e
s
t
o
r
e
d
 
f
r
o
m
 
c
e
r
t
i
f
i
e
d
 
E
x
a
c
t
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
-
P
l
a
n
 
I
s
s
u
e
 
A
u
d
i
t
 
a
r
t
i
f
a
c
t
;
 
f
u
t
u
r
e
 
c
h
a
n
g
e
s
 
m
u
s
t
 
p
r
e
s
e
r
v
e
 
I
D
s
.
 
|
 
P
L
A
N
 
C
O
R
R
E
C
T
E
D
 
|


|
 
R
e
t
r
y
 
c
o
n
t
r
a
d
i
c
t
i
o
n
 
|
 
P
u
b
l
i
c
 
r
o
u
t
e
s
 
p
l
u
s
 
i
n
t
e
r
n
a
l
 
c
o
m
m
a
n
d
 
|
 
R
e
t
r
y
F
a
i
l
e
d
D
e
l
i
v
e
r
y
T
a
s
k
 
i
n
t
e
r
n
a
l
-
o
n
l
y
 
|
 
F
i
n
a
l
 
R
e
c
o
n
c
i
l
e
d
 
S
p
e
c
i
f
i
c
a
t
i
o
n
;
 
c
o
r
r
e
c
t
e
d
 
P
l
a
n
 
|
 
D
o
c
u
m
e
n
t
a
t
i
o
n
 
c
o
r
r
e
c
t
e
d
;
 
n
o
 
r
u
n
t
i
m
e
 
r
o
u
t
e
 
e
x
i
s
t
s
.
 
|
 
P
L
A
N
 
C
O
R
R
E
C
T
E
D
 
|


|
 
E
v
i
d
e
n
c
e
 
c
o
n
t
r
a
d
i
c
t
i
o
n
 
|
 
D
O
C
U
M
E
N
T
/
S
I
G
N
A
T
U
R
E
 
c
o
n
f
l
i
c
t
 
|
 
P
H
O
T
O
/
S
I
G
N
A
T
U
R
E
_
R
E
F
E
R
E
N
C
E
/
N
O
T
E
 
w
i
t
h
 
e
x
a
c
t
 
b
o
u
n
d
s
 
|
 
F
i
n
a
l
 
R
e
c
o
n
c
i
l
e
d
 
S
p
e
c
i
f
i
c
a
t
i
o
n
;
 
c
o
r
r
e
c
t
e
d
 
P
l
a
n
 
|
 
R
u
n
t
i
m
e
 
e
n
f
o
r
c
e
m
e
n
t
 
r
e
m
a
i
n
s
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
/
v
e
r
i
f
i
c
a
t
i
o
n
.
 
|
 
P
L
A
N
 
C
O
R
R
E
C
T
E
D
 
|


|
 
T
a
s
k
 
u
n
i
q
u
e
n
e
s
s
 
c
o
n
t
r
a
d
i
c
t
i
o
n
 
|
 
b
u
s
i
n
e
s
s
_
i
d
-
b
a
s
e
d
 
u
n
i
q
u
e
n
e
s
s
 
a
p
p
e
a
r
e
d
 
i
n
 
d
o
c
u
m
e
n
t
s
 
|
 
U
N
I
Q
U
E
(
o
r
d
e
r
_
i
d
,
 
o
b
l
i
g
a
t
i
o
n
_
k
e
y
)
,
 
b
u
s
i
n
e
s
s
_
i
d
 
c
o
m
p
a
r
i
s
o
n
 
o
n
l
y
 
|
 
F
i
n
a
l
 
R
e
c
o
n
c
i
l
e
d
 
S
p
e
c
i
f
i
c
a
t
i
o
n
;
 
c
o
r
r
e
c
t
e
d
 
P
l
a
n
 
|
 
S
c
h
e
m
a
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
r
e
m
a
i
n
s
 
r
e
q
u
i
r
e
d
.
 
|
 
P
L
A
N
 
C
O
R
R
E
C
T
E
D
 
|


|
 
P
i
c
k
u
p
 
t
r
i
g
g
e
r
 
b
i
n
d
i
n
g
 
|
 
T
a
s
k
 
c
r
e
a
t
i
o
n
 
n
o
t
 
t
i
e
d
 
t
i
g
h
t
l
y
 
e
n
o
u
g
h
 
t
o
 
e
x
i
s
t
i
n
g
 
l
o
g
i
s
t
i
c
s
 
t
r
a
n
s
i
t
i
o
n
 
|
 
p
i
c
k
u
p
_
r
e
q
u
e
s
t
 
-
>
 
e
l
i
g
i
b
l
e
 
s
t
a
t
e
 
-
>
 
S
H
I
P
P
E
D
 
-
>
 
s
t
a
n
d
a
r
d
_
d
e
l
i
v
e
r
y
 
|
 
O
r
d
e
r
S
e
r
v
i
c
e
.
u
p
d
a
t
e
O
r
d
e
r
L
o
g
i
s
t
i
c
s
;
 
c
o
r
r
e
c
t
e
d
 
P
l
a
n
 
|
 
R
u
n
t
i
m
e
 
t
a
s
k
 
c
r
e
a
t
i
o
n
 
d
o
e
s
 
n
o
t
 
y
e
t
 
e
x
i
s
t
.
 
|
 
P
L
A
N
 
C
O
R
R
E
C
T
E
D
 
|


|
 
T
r
a
n
s
a
c
t
i
o
n
 
o
w
n
e
r
s
h
i
p
 
|
 
R
e
p
o
s
i
t
o
r
i
e
s
 
i
n
d
e
p
e
n
d
e
n
t
l
y
 
B
E
G
I
N
/
C
O
M
M
I
T
/
R
O
L
L
B
A
C
K
 
|
 
A
p
p
l
i
c
a
t
i
o
n
 
T
r
a
n
s
i
t
i
o
n
 
B
o
u
n
d
a
r
y
 
o
w
n
s
 
l
i
f
e
c
y
c
l
e
;
 
s
h
a
r
e
d
 
t
x
 
c
o
n
t
e
x
t
 
|
 
B
u
y
e
r
R
e
p
o
s
i
t
o
r
y
/
O
r
d
e
r
R
e
p
o
s
i
t
o
r
y
;
 
c
o
r
r
e
c
t
e
d
 
P
l
a
n
 
|
 
A
d
a
p
t
e
r
/
r
e
f
a
c
t
o
r
 
r
e
m
a
i
n
s
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
r
e
q
u
i
r
e
d
.
 
|
 
P
L
A
N
 
C
O
R
R
E
C
T
E
D
 
|


|
 
L
o
c
k
 
o
r
d
e
r
i
n
g
 
|
 
A
/
B
/
C
 
a
n
d
 
t
a
s
k
 
c
r
e
a
t
i
o
n
 
l
a
c
k
e
d
 
o
n
e
 
d
e
t
e
r
m
i
n
i
s
t
i
c
 
p
r
o
t
o
c
o
l
 
|
 
O
r
d
e
r
-
f
i
r
s
t
 
s
e
r
i
a
l
i
z
a
t
i
o
n
 
b
e
f
o
r
e
 
t
a
s
k
 
e
x
i
s
t
e
n
c
e
 
c
h
e
c
k
 
|
 
O
r
d
e
r
R
e
p
o
s
i
t
o
r
y
 
F
O
R
 
U
P
D
A
T
E
;
 
c
o
r
r
e
c
t
e
d
 
P
l
a
n
 
|
 
E
x
i
s
t
i
n
g
 
B
/
C
 
d
i
s
p
u
t
e
-
f
i
r
s
t
 
b
e
h
a
v
i
o
r
 
r
e
q
u
i
r
e
s
 
f
u
t
u
r
e
 
r
e
f
a
c
t
o
r
.
 
|
 
P
L
A
N
 
C
O
R
R
E
C
T
E
D
 
|


|
 
I
-
2
7
 
T
O
C
T
O
U
 
|
 
S
e
p
a
r
a
t
e
 
t
a
s
k
 
c
h
e
c
k
 
a
n
d
 
t
r
a
n
s
i
t
i
o
n
 
l
o
c
k
 
|
 
O
r
d
e
r
 
l
o
c
k
 
-
>
 
r
e
r
e
a
d
 
-
>
 
t
a
s
k
 
c
h
e
c
k
 
-
>
 
m
u
t
a
t
i
o
n
 
-
>
 
c
o
m
m
i
t
 
|
 
C
o
r
r
e
c
t
e
d
 
P
l
a
n
;
 
F
i
n
a
l
 
R
e
c
o
n
c
i
l
e
d
 
S
p
e
c
i
f
i
c
a
t
i
o
n
 
|
 
C
o
n
c
u
r
r
e
n
c
y
 
v
e
r
i
f
i
c
a
t
i
o
n
 
r
e
m
a
i
n
s
 
r
e
q
u
i
r
e
d
.
 
|
 
P
L
A
N
 
C
O
R
R
E
C
T
E
D
 
|


|
 
R
u
n
t
i
m
e
 
g
a
t
e
 
a
u
t
h
o
r
i
t
y
 
|
 
F
i
v
e
 
g
a
t
e
s
 
e
x
i
s
t
e
d
 
w
i
t
h
o
u
t
 
r
e
g
i
s
t
r
y
 
|
 
S
e
r
v
e
r
-
s
i
d
e
 
D
B
-
b
a
c
k
e
d
 
g
a
t
e
 
r
e
g
i
s
t
r
y
 
|
 
C
o
r
r
e
c
t
e
d
 
P
l
a
n
;
 
p
r
i
o
r
 
c
o
r
r
e
c
t
i
o
n
 
r
e
p
o
r
t
 
|
 
R
e
g
i
s
t
r
y
 
i
s
 
n
o
t
 
i
m
p
l
e
m
e
n
t
e
d
 
a
n
d
 
a
l
l
 
g
a
t
e
s
 
r
e
m
a
i
n
 
c
l
o
s
e
d
.
 
|
 
P
L
A
N
 
C
O
R
R
E
C
T
E
D
 
|

## 6. I-01–I-32 Reconciliation

| Item | Original Issue | Correction | Repository Compatibility | Status | Remaining Action |
|---|---|---|---|---|---|
|
 
I
-
0
1
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
P
l
a
n
/
s
p
e
c
 
n
o
w
 
d
i
s
t
i
n
g
u
i
s
h
 
c
u
r
r
e
n
t
 
A
/
B
/
C
 
f
r
o
m
 
f
u
t
u
r
e
 
D
;
 
t
a
r
g
e
t
 
t
o
t
a
l
 
i
s
 
f
o
u
r
.
 
|
 
W
r
i
t
e
r
 
i
n
v
e
n
t
o
r
y
 
s
e
c
t
i
o
n
s
 
a
n
d
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
.
 
|
 
P
l
a
n
/
s
p
e
c
 
n
o
w
 
d
i
s
t
i
n
g
u
i
s
h
 
c
u
r
r
e
n
t
 
A
/
B
/
C
 
f
r
o
m
 
f
u
t
u
r
e
 
D
;
 
t
a
r
g
e
t
 
t
o
t
a
l
 
i
s
 
f
o
u
r
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
0
2
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
H
i
s
t
o
r
i
c
a
l
 
c
o
r
r
e
c
t
i
o
n
-
s
e
s
s
i
o
n
 
b
a
s
e
l
i
n
e
 
i
s
 
n
o
t
 
a
u
t
h
o
r
i
t
a
t
i
v
e
;
 
f
r
e
s
h
 
b
a
s
e
l
i
n
e
 
i
s
 
r
e
q
u
i
r
e
d
 
b
e
f
o
r
e
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
§
3
.
 
|
 
H
i
s
t
o
r
i
c
a
l
 
c
o
r
r
e
c
t
i
o
n
-
s
e
s
s
i
o
n
 
b
a
s
e
l
i
n
e
 
i
s
 
n
o
t
 
a
u
t
h
o
r
i
t
a
t
i
v
e
;
 
f
r
e
s
h
 
b
a
s
e
l
i
n
e
 
i
s
 
r
e
q
u
i
r
e
d
 
b
e
f
o
r
e
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
0
3
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
I
n
i
t
i
a
l
 
P
h
a
s
e
 
0
A
 
a
n
d
 
p
o
s
t
-
p
r
o
t
e
c
t
i
o
n
 
P
h
a
s
e
 
0
B
 
w
r
i
t
e
r
 
s
c
a
n
s
 
a
r
e
 
s
e
p
a
r
a
t
e
d
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
§
§
6
-
7
.
 
|
 
I
n
i
t
i
a
l
 
P
h
a
s
e
 
0
A
 
a
n
d
 
p
o
s
t
-
p
r
o
t
e
c
t
i
o
n
 
P
h
a
s
e
 
0
B
 
w
r
i
t
e
r
 
s
c
a
n
s
 
a
r
e
 
s
e
p
a
r
a
t
e
d
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
0
4
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
M
i
g
r
a
t
i
o
n
 
o
r
d
e
r
i
n
g
,
 
p
r
e
f
l
i
g
h
t
,
 
f
a
i
l
u
r
e
 
s
t
o
p
,
 
a
n
d
 
n
o
n
-
d
e
s
t
r
u
c
t
i
v
e
 
r
o
l
l
b
a
c
k
/
d
e
a
c
t
i
v
a
t
i
o
n
 
a
r
e
 
d
e
f
i
n
e
d
 
a
s
 
f
u
t
u
r
e
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
r
e
r
e
q
u
i
s
i
t
e
s
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
1
5
.
 
|
 
M
i
g
r
a
t
i
o
n
 
o
r
d
e
r
i
n
g
,
 
p
r
e
f
l
i
g
h
t
,
 
f
a
i
l
u
r
e
 
s
t
o
p
,
 
a
n
d
 
n
o
n
-
d
e
s
t
r
u
c
t
i
v
e
 
r
o
l
l
b
a
c
k
/
d
e
a
c
t
i
v
a
t
i
o
n
 
a
r
e
 
d
e
f
i
n
e
d
 
a
s
 
f
u
t
u
r
e
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
r
e
r
e
q
u
i
s
i
t
e
s
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
0
5
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
C
a
p
a
b
i
l
i
t
y
 
g
r
a
n
t
/
s
u
s
p
e
n
d
/
r
e
v
o
k
e
/
r
e
s
t
o
r
e
 
o
p
e
r
a
t
i
o
n
s
 
a
n
d
 
o
w
n
e
r
-
o
n
l
y
 
a
u
t
h
o
r
i
t
y
 
a
r
e
 
d
e
f
i
n
e
d
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
1
.
 
|
 
C
a
p
a
b
i
l
i
t
y
 
g
r
a
n
t
/
s
u
s
p
e
n
d
/
r
e
v
o
k
e
/
r
e
s
t
o
r
e
 
o
p
e
r
a
t
i
o
n
s
 
a
n
d
 
o
w
n
e
r
-
o
n
l
y
 
a
u
t
h
o
r
i
t
y
 
a
r
e
 
d
e
f
i
n
e
d
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
0
6
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
S
u
s
p
e
n
s
i
o
n
/
r
e
v
o
c
a
t
i
o
n
 
f
a
i
l
-
c
l
o
s
e
d
 
e
f
f
e
c
t
s
 
o
n
 
a
s
s
i
g
n
m
e
n
t
s
 
a
n
d
 
r
e
a
s
s
i
g
n
m
e
n
t
 
a
r
e
 
d
e
f
i
n
e
d
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
2
.
 
|
 
S
u
s
p
e
n
s
i
o
n
/
r
e
v
o
c
a
t
i
o
n
 
f
a
i
l
-
c
l
o
s
e
d
 
e
f
f
e
c
t
s
 
o
n
 
a
s
s
i
g
n
m
e
n
t
s
 
a
n
d
 
r
e
a
s
s
i
g
n
m
e
n
t
 
a
r
e
 
d
e
f
i
n
e
d
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
0
7
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
O
r
d
e
r
 
S
t
a
t
e
 
S
e
r
v
i
c
e
 
i
n
t
e
r
n
a
l
 
c
o
n
t
r
a
c
t
,
 
l
o
c
k
,
 
r
e
r
e
a
d
,
 
v
e
r
s
i
o
n
,
 
t
r
a
n
s
i
t
i
o
n
,
 
a
n
d
 
t
r
a
c
k
i
n
g
 
r
e
s
p
o
n
s
i
b
i
l
i
t
i
e
s
 
a
r
e
 
e
x
p
l
i
c
i
t
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
3
.
 
|
 
O
r
d
e
r
 
S
t
a
t
e
 
S
e
r
v
i
c
e
 
i
n
t
e
r
n
a
l
 
c
o
n
t
r
a
c
t
,
 
l
o
c
k
,
 
r
e
r
e
a
d
,
 
v
e
r
s
i
o
n
,
 
t
r
a
n
s
i
t
i
o
n
,
 
a
n
d
 
t
r
a
c
k
i
n
g
 
r
e
s
p
o
n
s
i
b
i
l
i
t
i
e
s
 
a
r
e
 
e
x
p
l
i
c
i
t
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
0
8
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
O
r
d
e
r
 
S
t
a
t
e
 
S
e
r
v
i
c
e
 
o
w
n
s
 
t
h
e
 
a
c
t
u
a
l
 
O
r
d
e
r
 
l
o
c
k
;
 
t
h
e
 
A
p
p
l
i
c
a
t
i
o
n
 
T
r
a
n
s
i
t
i
o
n
 
B
o
u
n
d
a
r
y
 
o
w
n
s
 
t
r
a
n
s
a
c
t
i
o
n
 
l
i
f
e
c
y
c
l
e
.
 
|
 
B
u
s
i
n
e
s
s
 
I
d
e
n
t
i
t
y
 
D
e
c
i
s
i
o
n
 
§
1
2
;
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
3
.
 
|
 
O
r
d
e
r
 
S
t
a
t
e
 
S
e
r
v
i
c
e
 
o
w
n
s
 
t
h
e
 
a
c
t
u
a
l
 
O
r
d
e
r
 
l
o
c
k
;
 
t
h
e
 
A
p
p
l
i
c
a
t
i
o
n
 
T
r
a
n
s
i
t
i
o
n
 
B
o
u
n
d
a
r
y
 
o
w
n
s
 
t
r
a
n
s
a
c
t
i
o
n
 
l
i
f
e
c
y
c
l
e
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
0
9
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
T
a
s
k
-
c
r
e
a
t
i
o
n
 
d
e
p
e
n
d
e
n
c
y
 
r
e
f
e
r
e
n
c
e
s
 
P
h
a
s
e
 
1
0
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
e
d
 
r
e
f
e
r
e
n
c
e
.
 
|
 
T
a
s
k
-
c
r
e
a
t
i
o
n
 
d
e
p
e
n
d
e
n
c
y
 
r
e
f
e
r
e
n
c
e
s
 
P
h
a
s
e
 
1
0
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
1
0
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
S
y
s
t
e
m
 
a
c
t
o
r
 
a
t
t
r
i
b
u
t
i
o
n
 
i
s
 
e
x
p
l
i
c
i
t
l
y
 
d
i
s
t
i
n
g
u
i
s
h
e
d
 
f
r
o
m
 
h
u
m
a
n
 
d
e
l
i
v
e
r
y
 
a
c
t
o
r
s
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
4
.
 
|
 
S
y
s
t
e
m
 
a
c
t
o
r
 
a
t
t
r
i
b
u
t
i
o
n
 
i
s
 
e
x
p
l
i
c
i
t
l
y
 
d
i
s
t
i
n
g
u
i
s
h
e
d
 
f
r
o
m
 
h
u
m
a
n
 
d
e
l
i
v
e
r
y
 
a
c
t
o
r
s
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
1
1
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
p
i
c
k
u
p
_
r
e
q
u
e
s
t
 
i
s
 
e
x
p
l
i
c
i
t
l
y
 
b
o
u
n
d
 
t
o
 
t
h
e
 
e
l
i
g
i
b
l
e
 
s
o
u
r
c
e
 
s
t
a
t
e
s
,
 
S
H
I
P
P
E
D
 
t
r
a
n
s
i
t
i
o
n
,
 
a
n
d
 
s
t
a
n
d
a
r
d
_
d
e
l
i
v
e
r
y
 
e
v
a
l
u
a
t
i
o
n
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
a
d
d
e
n
d
u
m
.
 
|
 
p
i
c
k
u
p
_
r
e
q
u
e
s
t
 
i
s
 
e
x
p
l
i
c
i
t
l
y
 
b
o
u
n
d
 
t
o
 
t
h
e
 
e
l
i
g
i
b
l
e
 
s
o
u
r
c
e
 
s
t
a
t
e
s
,
 
S
H
I
P
P
E
D
 
t
r
a
n
s
i
t
i
o
n
,
 
a
n
d
 
s
t
a
n
d
a
r
d
_
d
e
l
i
v
e
r
y
 
e
v
a
l
u
a
t
i
o
n
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
1
2
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
C
o
n
c
u
r
r
e
n
t
 
d
u
p
l
i
c
a
t
e
 
b
e
h
a
v
i
o
r
 
i
s
 
d
e
t
e
r
m
i
n
i
s
t
i
c
:
 
s
e
r
i
a
l
i
z
e
,
 
c
o
m
p
a
r
e
 
s
e
r
v
e
r
-
d
e
r
i
v
e
d
 
o
b
l
i
g
a
t
i
o
n
 
i
d
e
n
t
i
t
y
,
 
a
n
d
 
r
e
t
u
r
n
/
r
e
j
e
c
t
 
a
c
c
o
r
d
i
n
g
 
t
o
 
m
a
t
c
h
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
t
a
s
k
 
u
n
i
q
u
e
n
e
s
s
 
c
o
n
t
r
a
c
t
.
 
|
 
C
o
n
c
u
r
r
e
n
t
 
d
u
p
l
i
c
a
t
e
 
b
e
h
a
v
i
o
r
 
i
s
 
d
e
t
e
r
m
i
n
i
s
t
i
c
:
 
s
e
r
i
a
l
i
z
e
,
 
c
o
m
p
a
r
e
 
s
e
r
v
e
r
-
d
e
r
i
v
e
d
 
o
b
l
i
g
a
t
i
o
n
 
i
d
e
n
t
i
t
y
,
 
a
n
d
 
r
e
t
u
r
n
/
r
e
j
e
c
t
 
a
c
c
o
r
d
i
n
g
 
t
o
 
m
a
t
c
h
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
1
3
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
s
t
a
n
d
a
r
d
_
d
e
l
i
v
e
r
y
 
i
s
 
t
h
e
 
c
a
n
o
n
i
c
a
l
 
o
b
l
i
g
a
t
i
o
n
 
k
e
y
 
a
n
d
 
t
h
e
 
u
n
i
q
u
e
n
e
s
s
 
c
o
n
t
r
a
c
t
 
i
s
 
e
x
p
l
i
c
i
t
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
a
d
d
e
n
d
u
m
.
 
|
 
s
t
a
n
d
a
r
d
_
d
e
l
i
v
e
r
y
 
i
s
 
t
h
e
 
c
a
n
o
n
i
c
a
l
 
o
b
l
i
g
a
t
i
o
n
 
k
e
y
 
a
n
d
 
t
h
e
 
u
n
i
q
u
e
n
e
s
s
 
c
o
n
t
r
a
c
t
 
i
s
 
e
x
p
l
i
c
i
t
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
1
4
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
A
s
s
i
g
n
m
e
n
t
 
m
a
n
a
g
e
m
e
n
t
 
o
p
e
r
a
t
i
o
n
s
 
a
r
e
 
e
x
p
l
i
c
i
t
l
y
 
e
n
u
m
e
r
a
t
e
d
 
a
n
d
 
c
a
n
n
o
t
 
c
r
e
a
t
e
 
t
a
s
k
s
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
5
.
 
|
 
A
s
s
i
g
n
m
e
n
t
 
m
a
n
a
g
e
m
e
n
t
 
o
p
e
r
a
t
i
o
n
s
 
a
r
e
 
e
x
p
l
i
c
i
t
l
y
 
e
n
u
m
e
r
a
t
e
d
 
a
n
d
 
c
a
n
n
o
t
 
c
r
e
a
t
e
 
t
a
s
k
s
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
1
5
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
A
s
s
i
g
n
m
e
n
t
 
a
c
t
o
r
s
,
 
e
x
p
e
c
t
e
d
-
v
e
r
s
i
o
n
 
c
h
e
c
k
s
,
 
p
r
e
c
o
n
d
i
t
i
o
n
s
,
 
a
n
d
 
a
u
d
i
t
 
p
a
r
t
i
c
i
p
a
t
i
o
n
 
a
r
e
 
r
e
q
u
i
r
e
d
 
b
y
 
t
h
e
 
c
o
m
m
a
n
d
 
c
o
n
t
r
a
c
t
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
5
.
 
|
 
A
s
s
i
g
n
m
e
n
t
 
a
c
t
o
r
s
,
 
e
x
p
e
c
t
e
d
-
v
e
r
s
i
o
n
 
c
h
e
c
k
s
,
 
p
r
e
c
o
n
d
i
t
i
o
n
s
,
 
a
n
d
 
a
u
d
i
t
 
p
a
r
t
i
c
i
p
a
t
i
o
n
 
a
r
e
 
r
e
q
u
i
r
e
d
 
b
y
 
t
h
e
 
c
o
m
m
a
n
d
 
c
o
n
t
r
a
c
t
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
1
6
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
F
A
I
L
E
D
 
-
>
 
I
N
_
P
R
O
G
R
E
S
S
 
i
s
 
t
h
e
 
c
a
n
o
n
i
c
a
l
 
r
e
t
r
y
 
t
r
a
n
s
i
t
i
o
n
 
f
o
r
 
t
h
e
 
s
a
m
e
 
t
a
s
k
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
6
.
 
|
 
F
A
I
L
E
D
 
-
>
 
I
N
_
P
R
O
G
R
E
S
S
 
i
s
 
t
h
e
 
c
a
n
o
n
i
c
a
l
 
r
e
t
r
y
 
t
r
a
n
s
i
t
i
o
n
 
f
o
r
 
t
h
e
 
s
a
m
e
 
t
a
s
k
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
1
7
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
R
e
t
r
y
 
i
s
 
o
n
l
y
 
R
e
t
r
y
F
a
i
l
e
d
D
e
l
i
v
e
r
y
T
a
s
k
,
 
i
n
t
e
r
n
a
l
-
o
n
l
y
,
 
a
u
t
h
o
r
i
z
a
t
i
o
n
-
b
o
u
n
d
,
 
a
n
d
 
t
a
s
k
-
p
r
e
s
e
r
v
i
n
g
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
a
d
d
e
n
d
u
m
/
d
e
t
a
i
l
 
§
6
.
 
|
 
R
e
t
r
y
 
i
s
 
o
n
l
y
 
R
e
t
r
y
F
a
i
l
e
d
D
e
l
i
v
e
r
y
T
a
s
k
,
 
i
n
t
e
r
n
a
l
-
o
n
l
y
,
 
a
u
t
h
o
r
i
z
a
t
i
o
n
-
b
o
u
n
d
,
 
a
n
d
 
t
a
s
k
-
p
r
e
s
e
r
v
i
n
g
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
1
8
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
P
r
o
v
i
d
e
r
 
s
e
s
s
i
o
n
 
i
s
s
u
e
/
r
e
v
o
k
e
/
e
x
p
i
r
e
/
r
o
t
a
t
e
/
i
n
v
a
l
i
d
a
t
e
 
l
i
f
e
c
y
c
l
e
 
i
s
 
d
e
f
i
n
e
d
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
7
.
 
|
 
P
r
o
v
i
d
e
r
 
s
e
s
s
i
o
n
 
i
s
s
u
e
/
r
e
v
o
k
e
/
e
x
p
i
r
e
/
r
o
t
a
t
e
/
i
n
v
a
l
i
d
a
t
e
 
l
i
f
e
c
y
c
l
e
 
i
s
 
d
e
f
i
n
e
d
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
1
9
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
E
x
t
e
r
n
a
l
 
e
v
i
d
e
n
c
e
 
s
t
o
r
a
g
e
 
u
s
e
s
 
s
t
a
g
i
n
g
/
f
i
n
a
l
i
z
a
t
i
o
n
 
a
n
d
 
o
r
p
h
a
n
 
r
e
c
o
n
c
i
l
i
a
t
i
o
n
;
 
D
B
 
r
o
l
l
b
a
c
k
 
i
s
 
n
o
t
 
t
r
e
a
t
e
d
 
a
s
 
o
b
j
e
c
t
 
r
o
l
l
b
a
c
k
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
e
v
i
d
e
n
c
e
 
s
e
c
t
i
o
n
 
a
n
d
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
.
 
|
 
E
x
t
e
r
n
a
l
 
e
v
i
d
e
n
c
e
 
s
t
o
r
a
g
e
 
u
s
e
s
 
s
t
a
g
i
n
g
/
f
i
n
a
l
i
z
a
t
i
o
n
 
a
n
d
 
o
r
p
h
a
n
 
r
e
c
o
n
c
i
l
i
a
t
i
o
n
;
 
D
B
 
r
o
l
l
b
a
c
k
 
i
s
 
n
o
t
 
t
r
e
a
t
e
d
 
a
s
 
o
b
j
e
c
t
 
r
o
l
l
b
a
c
k
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
2
0
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
E
v
i
d
e
n
c
e
 
r
e
t
r
i
e
v
a
l
 
u
s
e
s
 
p
r
i
v
a
t
e
 
a
u
t
h
o
r
i
z
a
t
i
o
n
 
o
r
 
s
h
o
r
t
-
l
i
v
e
d
 
r
e
t
r
i
e
v
a
l
 
r
e
f
e
r
e
n
c
e
s
 
a
n
d
 
i
s
 
a
u
d
i
t
e
d
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
8
.
 
|
 
E
v
i
d
e
n
c
e
 
r
e
t
r
i
e
v
a
l
 
u
s
e
s
 
p
r
i
v
a
t
e
 
a
u
t
h
o
r
i
z
a
t
i
o
n
 
o
r
 
s
h
o
r
t
-
l
i
v
e
d
 
r
e
t
r
i
e
v
a
l
 
r
e
f
e
r
e
n
c
e
s
 
a
n
d
 
i
s
 
a
u
d
i
t
e
d
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
2
1
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
M
i
n
i
m
u
m
 
a
c
t
o
r
-
s
c
o
p
e
d
 
t
a
s
k
/
d
e
t
a
i
l
/
a
s
s
i
g
n
m
e
n
t
/
e
x
e
c
u
t
i
o
n
-
c
o
n
t
e
x
t
 
r
e
a
d
 
m
o
d
e
l
 
i
s
 
d
e
f
i
n
e
d
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
9
.
 
|
 
M
i
n
i
m
u
m
 
a
c
t
o
r
-
s
c
o
p
e
d
 
t
a
s
k
/
d
e
t
a
i
l
/
a
s
s
i
g
n
m
e
n
t
/
e
x
e
c
u
t
i
o
n
-
c
o
n
t
e
x
t
 
r
e
a
d
 
m
o
d
e
l
 
i
s
 
d
e
f
i
n
e
d
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
2
2
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
R
e
t
e
n
t
i
o
n
/
d
i
s
p
o
s
i
t
i
o
n
 
s
e
l
e
c
t
i
o
n
,
 
l
e
g
a
l
 
h
o
l
d
,
 
t
e
r
m
i
n
a
l
 
s
t
a
t
e
s
,
 
a
u
d
i
t
,
 
a
n
d
 
b
o
u
n
d
e
d
 
r
e
t
r
y
 
a
r
e
 
d
e
f
i
n
e
d
 
s
e
p
a
r
a
t
e
l
y
 
f
r
o
m
 
c
o
m
p
l
e
t
i
o
n
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
1
0
.
 
|
 
R
e
t
e
n
t
i
o
n
/
d
i
s
p
o
s
i
t
i
o
n
 
s
e
l
e
c
t
i
o
n
,
 
l
e
g
a
l
 
h
o
l
d
,
 
t
e
r
m
i
n
a
l
 
s
t
a
t
e
s
,
 
a
u
d
i
t
,
 
a
n
d
 
b
o
u
n
d
e
d
 
r
e
t
r
y
 
a
r
e
 
d
e
f
i
n
e
d
 
s
e
p
a
r
a
t
e
l
y
 
f
r
o
m
 
c
o
m
p
l
e
t
i
o
n
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
2
3
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
A
d
m
i
n
 
i
n
t
e
r
v
e
n
t
i
o
n
 
i
s
 
d
e
c
o
m
p
o
s
e
d
 
i
n
t
o
 
t
a
s
k
/
a
s
s
i
g
n
m
e
n
t
 
o
p
e
r
a
t
i
o
n
s
 
a
n
d
 
s
e
p
a
r
a
t
e
 
f
r
o
m
 
g
l
o
b
a
l
 
o
r
d
e
r
-
s
t
a
t
e
 
a
u
t
h
o
r
i
t
y
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
1
1
.
 
|
 
A
d
m
i
n
 
i
n
t
e
r
v
e
n
t
i
o
n
 
i
s
 
d
e
c
o
m
p
o
s
e
d
 
i
n
t
o
 
t
a
s
k
/
a
s
s
i
g
n
m
e
n
t
 
o
p
e
r
a
t
i
o
n
s
 
a
n
d
 
s
e
p
a
r
a
t
e
 
f
r
o
m
 
g
l
o
b
a
l
 
o
r
d
e
r
-
s
t
a
t
e
 
a
u
t
h
o
r
i
t
y
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
2
4
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
A
/
B
/
C
 
a
r
e
 
e
x
p
l
i
c
i
t
l
y
 
d
o
c
u
m
e
n
t
e
d
 
a
s
 
l
e
g
a
c
y
 
c
o
r
r
e
c
t
i
o
n
 
e
x
c
e
p
t
i
o
n
s
,
 
n
o
t
 
J
o
b
 
2
.
1
1
 
d
e
l
i
v
e
r
y
 
i
n
t
e
r
v
e
n
t
i
o
n
/
c
o
m
p
l
e
t
i
o
n
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
1
1
.
 
|
 
A
/
B
/
C
 
a
r
e
 
e
x
p
l
i
c
i
t
l
y
 
d
o
c
u
m
e
n
t
e
d
 
a
s
 
l
e
g
a
c
y
 
c
o
r
r
e
c
t
i
o
n
 
e
x
c
e
p
t
i
o
n
s
,
 
n
o
t
 
J
o
b
 
2
.
1
1
 
d
e
l
i
v
e
r
y
 
i
n
t
e
r
v
e
n
t
i
o
n
/
c
o
m
p
l
e
t
i
o
n
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
2
5
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
A
 
s
i
n
g
l
e
 
t
w
o
-
p
h
a
s
e
 
i
d
e
m
p
o
t
e
n
c
y
 
p
r
o
t
o
c
o
l
 
i
s
 
d
e
f
i
n
e
d
:
 
c
o
m
m
i
t
t
e
d
 
r
e
s
e
r
v
a
t
i
o
n
 
t
r
a
n
s
a
c
t
i
o
n
,
 
t
h
e
n
 
d
o
m
a
i
n
 
m
u
t
a
t
i
o
n
/
f
i
n
a
l
i
z
a
t
i
o
n
 
t
r
a
n
s
a
c
t
i
o
n
 
w
i
t
h
 
f
e
n
c
i
n
g
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
1
2
;
 
F
i
n
a
l
 
R
e
c
o
n
c
i
l
e
d
 
S
p
e
c
i
f
i
c
a
t
i
o
n
 
i
d
e
m
p
o
t
e
n
c
y
 
s
e
c
t
i
o
n
.
 
|
 
A
 
s
i
n
g
l
e
 
t
w
o
-
p
h
a
s
e
 
i
d
e
m
p
o
t
e
n
c
y
 
p
r
o
t
o
c
o
l
 
i
s
 
d
e
f
i
n
e
d
:
 
c
o
m
m
i
t
t
e
d
 
r
e
s
e
r
v
a
t
i
o
n
 
t
r
a
n
s
a
c
t
i
o
n
,
 
t
h
e
n
 
d
o
m
a
i
n
 
m
u
t
a
t
i
o
n
/
f
i
n
a
l
i
z
a
t
i
o
n
 
t
r
a
n
s
a
c
t
i
o
n
 
w
i
t
h
 
f
e
n
c
i
n
g
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
2
6
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
C
o
m
m
a
n
d
 
D
T
O
/
e
r
r
o
r
 
r
e
q
u
i
r
e
m
e
n
t
s
 
n
o
w
 
r
e
q
u
i
r
e
 
s
e
r
v
e
r
-
d
e
r
i
v
e
d
 
i
d
e
n
t
i
t
y
,
 
b
o
u
n
d
s
,
 
e
n
u
m
s
,
 
e
x
p
e
c
t
e
d
 
v
e
r
s
i
o
n
,
 
i
d
e
m
p
o
t
e
n
c
y
,
 
a
n
d
 
c
a
n
o
n
i
c
a
l
 
d
o
m
a
i
n
 
e
r
r
o
r
s
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
1
3
.
 
|
 
C
o
m
m
a
n
d
 
D
T
O
/
e
r
r
o
r
 
r
e
q
u
i
r
e
m
e
n
t
s
 
n
o
w
 
r
e
q
u
i
r
e
 
s
e
r
v
e
r
-
d
e
r
i
v
e
d
 
i
d
e
n
t
i
t
y
,
 
b
o
u
n
d
s
,
 
e
n
u
m
s
,
 
e
x
p
e
c
t
e
d
 
v
e
r
s
i
o
n
,
 
i
d
e
m
p
o
t
e
n
c
y
,
 
a
n
d
 
c
a
n
o
n
i
c
a
l
 
d
o
m
a
i
n
 
e
r
r
o
r
s
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
2
7
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
C
a
n
o
n
i
c
a
l
 
O
r
d
e
r
-
f
i
r
s
t
 
s
e
r
i
a
l
i
z
a
t
i
o
n
,
 
r
e
r
e
a
d
,
 
b
u
s
i
n
e
s
s
 
d
e
r
i
v
a
t
i
o
n
,
 
a
n
d
 
t
a
s
k
 
c
h
e
c
k
 
a
r
e
 
e
x
p
l
i
c
i
t
;
 
A
/
B
/
C
 
m
u
s
t
 
u
s
e
 
t
h
e
 
s
a
m
e
 
b
o
u
n
d
a
r
y
 
b
e
f
o
r
e
 
t
a
s
k
 
c
h
e
c
k
s
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
a
d
d
e
n
d
u
m
 
a
n
d
 
I
-
2
7
 
m
o
d
e
l
.
 
|
 
C
a
n
o
n
i
c
a
l
 
O
r
d
e
r
-
f
i
r
s
t
 
s
e
r
i
a
l
i
z
a
t
i
o
n
,
 
r
e
r
e
a
d
,
 
b
u
s
i
n
e
s
s
 
d
e
r
i
v
a
t
i
o
n
,
 
a
n
d
 
t
a
s
k
 
c
h
e
c
k
 
a
r
e
 
e
x
p
l
i
c
i
t
;
 
A
/
B
/
C
 
m
u
s
t
 
u
s
e
 
t
h
e
 
s
a
m
e
 
b
o
u
n
d
a
r
y
 
b
e
f
o
r
e
 
t
a
s
k
 
c
h
e
c
k
s
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
2
8
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
T
h
e
 
c
o
r
r
e
c
t
i
o
n
 
p
a
c
k
a
g
e
 
e
x
p
l
i
c
i
t
l
y
 
r
e
q
u
i
r
e
s
 
d
e
t
e
r
m
i
n
i
s
t
i
c
 
A
/
B
/
C
-
v
e
r
s
u
s
-
t
a
s
k
-
c
r
e
a
t
i
o
n
 
r
a
c
e
 
t
e
s
t
s
 
i
n
 
l
a
t
e
r
 
v
e
r
i
f
i
c
a
t
i
o
n
;
 
n
o
 
t
e
s
t
s
 
w
e
r
e
 
r
u
n
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
w
r
i
t
e
r
 
r
e
-
s
c
a
n
/
v
e
r
i
f
i
c
a
t
i
o
n
 
r
e
q
u
i
r
e
m
e
n
t
s
.
 
|
 
T
h
e
 
c
o
r
r
e
c
t
i
o
n
 
p
a
c
k
a
g
e
 
e
x
p
l
i
c
i
t
l
y
 
r
e
q
u
i
r
e
s
 
d
e
t
e
r
m
i
n
i
s
t
i
c
 
A
/
B
/
C
-
v
e
r
s
u
s
-
t
a
s
k
-
c
r
e
a
t
i
o
n
 
r
a
c
e
 
t
e
s
t
s
 
i
n
 
l
a
t
e
r
 
v
e
r
i
f
i
c
a
t
i
o
n
;
 
n
o
 
t
e
s
t
s
 
w
e
r
e
 
r
u
n
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
2
9
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
F
u
t
u
r
e
 
a
u
t
h
o
r
i
t
a
t
i
v
e
 
g
a
t
e
 
p
e
r
s
i
s
t
e
n
c
e
 
i
s
 
e
x
p
l
i
c
i
t
l
y
 
a
 
s
e
r
v
e
r
-
s
i
d
e
 
d
a
t
a
b
a
s
e
-
b
a
c
k
e
d
 
r
e
g
i
s
t
r
y
;
 
a
l
l
 
f
i
v
e
 
g
a
t
e
s
 
r
e
m
a
i
n
 
c
l
o
s
e
d
 
a
n
d
 
n
o
 
r
e
g
i
s
t
r
y
 
c
u
r
r
e
n
t
l
y
 
e
x
i
s
t
s
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
a
d
d
e
n
d
u
m
.
 
|
 
F
u
t
u
r
e
 
a
u
t
h
o
r
i
t
a
t
i
v
e
 
g
a
t
e
 
p
e
r
s
i
s
t
e
n
c
e
 
i
s
 
e
x
p
l
i
c
i
t
l
y
 
a
 
s
e
r
v
e
r
-
s
i
d
e
 
d
a
t
a
b
a
s
e
-
b
a
c
k
e
d
 
r
e
g
i
s
t
r
y
;
 
a
l
l
 
f
i
v
e
 
g
a
t
e
s
 
r
e
m
a
i
n
 
c
l
o
s
e
d
 
a
n
d
 
n
o
 
r
e
g
i
s
t
r
y
 
c
u
r
r
e
n
t
l
y
 
e
x
i
s
t
s
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
3
0
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
E
v
e
r
y
 
f
u
t
u
r
e
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
h
a
s
e
 
m
u
s
t
 
p
u
b
l
i
s
h
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
e
v
i
d
e
n
c
e
,
 
v
e
r
i
f
i
c
a
t
i
o
n
 
e
v
i
d
e
n
c
e
,
 
a
c
c
e
p
t
a
n
c
e
,
 
b
l
o
c
k
e
r
,
 
c
o
m
p
l
e
t
i
o
n
 
c
r
i
t
e
r
i
o
n
,
 
a
n
d
 
s
t
a
t
u
s
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
P
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
d
e
t
a
i
l
 
§
1
4
.
 
|
 
E
v
e
r
y
 
f
u
t
u
r
e
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
h
a
s
e
 
m
u
s
t
 
p
u
b
l
i
s
h
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
e
v
i
d
e
n
c
e
,
 
v
e
r
i
f
i
c
a
t
i
o
n
 
e
v
i
d
e
n
c
e
,
 
a
c
c
e
p
t
a
n
c
e
,
 
b
l
o
c
k
e
r
,
 
c
o
m
p
l
e
t
i
o
n
 
c
r
i
t
e
r
i
o
n
,
 
a
n
d
 
s
t
a
t
u
s
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
3
1
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
W
r
i
t
e
r
 
C
'
s
 
c
o
r
r
e
c
t
i
o
n
 
`
r
e
a
s
o
n
`
 
a
n
d
 
d
i
s
p
u
t
e
 
`
r
e
s
o
l
u
t
i
o
n
N
o
t
e
`
 
a
r
e
 
s
e
p
a
r
a
t
e
 
c
o
n
c
e
p
t
s
;
 
t
h
e
 
c
o
r
r
e
c
t
i
o
n
 
r
e
a
s
o
n
 
i
s
 
i
n
d
e
p
e
n
d
e
n
t
l
y
 
r
e
q
u
i
r
e
d
 
a
n
d
 
a
u
d
i
t
e
d
.
 
|
 
E
x
i
s
t
i
n
g
 
r
e
c
o
n
c
i
l
e
d
 
W
r
i
t
e
r
 
C
 
c
o
n
t
r
a
c
t
 
p
l
u
s
 
c
o
r
r
e
c
t
i
o
n
 
a
d
d
e
n
d
u
m
.
 
|
 
W
r
i
t
e
r
 
C
'
s
 
c
o
r
r
e
c
t
i
o
n
 
`
r
e
a
s
o
n
`
 
a
n
d
 
d
i
s
p
u
t
e
 
`
r
e
s
o
l
u
t
i
o
n
N
o
t
e
`
 
a
r
e
 
s
e
p
a
r
a
t
e
 
c
o
n
c
e
p
t
s
;
 
t
h
e
 
c
o
r
r
e
c
t
i
o
n
 
r
e
a
s
o
n
 
i
s
 
i
n
d
e
p
e
n
d
e
n
t
l
y
 
r
e
q
u
i
r
e
d
 
a
n
d
 
a
u
d
i
t
e
d
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|


|
 
I
-
3
2
 
|
 
S
e
e
 
c
a
n
o
n
i
c
a
l
 
l
e
d
g
e
r
 
f
o
r
 
f
r
o
z
e
n
 
o
r
i
g
i
n
a
l
 
w
o
r
d
i
n
g
.
 
|
 
E
v
i
d
e
n
c
e
 
k
i
n
d
s
 
a
n
d
 
e
x
a
c
t
 
b
o
u
n
d
s
 
a
r
e
 
s
i
n
g
u
l
a
r
:
 
P
H
O
T
O
,
 
S
I
G
N
A
T
U
R
E
_
R
E
F
E
R
E
N
C
E
,
 
N
O
T
E
;
 
1
0
 
i
t
e
m
s
,
 
1
0
 
M
i
B
/
o
b
j
e
c
t
,
 
1
,
0
2
4
-
c
h
a
r
 
N
O
T
E
,
 
J
P
E
G
/
P
N
G
/
P
D
F
,
 
2
5
 
M
i
B
 
a
g
g
r
e
g
a
t
e
.
 
|
 
B
u
s
i
n
e
s
s
/
p
l
a
n
 
c
o
r
r
e
c
t
i
o
n
 
a
d
d
e
n
d
u
m
 
a
n
d
 
F
i
n
a
l
 
R
e
c
o
n
c
i
l
e
d
 
S
p
e
c
i
f
i
c
a
t
i
o
n
.
 
|
 
E
v
i
d
e
n
c
e
 
k
i
n
d
s
 
a
n
d
 
e
x
a
c
t
 
b
o
u
n
d
s
 
a
r
e
 
s
i
n
g
u
l
a
r
:
 
P
H
O
T
O
,
 
S
I
G
N
A
T
U
R
E
_
R
E
F
E
R
E
N
C
E
,
 
N
O
T
E
;
 
1
0
 
i
t
e
m
s
,
 
1
0
 
M
i
B
/
o
b
j
e
c
t
,
 
1
,
0
2
4
-
c
h
a
r
 
N
O
T
E
,
 
J
P
E
G
/
P
N
G
/
P
D
F
,
 
2
5
 
M
i
B
 
a
g
g
r
e
g
a
t
e
.
 
|
 
I
m
p
l
e
m
e
n
t
a
t
i
o
n
 
a
n
d
/
o
r
 
v
e
r
i
f
i
c
a
t
i
o
n
 
w
h
e
r
e
 
r
e
q
u
i
r
e
d
;
 
n
o
 
i
m
p
l
e
m
e
n
t
a
t
i
o
n
 
p
e
r
f
o
r
m
e
d
 
i
n
 
t
h
i
s
 
c
y
c
l
e
.
 
|

## 7. Canonical Contracts

### Retry

`RetryFailedDeliveryTask` is internal-only. No public retry API is part of Job 2.11.

### Evidence

Exactly `PHOTO`, `SIGNATURE_REFERENCE`, `NOTE`; maximum 10 items per attempt; maximum 10 MiB/object; maximum 1,024-character NOTE; JPEG/PNG/PDF; maximum 25 MiB aggregate. These are design requirements only.

### Task uniqueness

`UNIQUE(order_id, obligation_key)` with `standard_delivery`. `business_id` is a comparison/identity attribute and not the primary uniqueness key.

### Pickup transition

`POST /api/admin/orders/:id/logistics` with `action = pickup_request` is the sole Job 2.11 delivery-task trigger. The transition is atomic with business derivation and task creation. `shipping_label` is not a task trigger.

### Transaction and locking

Application Transition Boundary owns transaction lifecycle. Order State Service owns the actual Order `FOR UPDATE` lock. Canonical sequence: Order lock -> reread Order -> derive/validate business -> reread task -> mutate -> commit.

### Runtime gates

The future authoritative location is a server-side database-backed gate registry. It is not implemented. All five gates remain closed.

## 8. Negative Checks

- Client-selected business identity: prohibited by the corrected architecture.
- Client-selected authoritative seller identity: prohibited for business binding; seller is derived from the locked product.
- Current membership as historical truth: explicitly rejected.
- Current product/profile/onboarding metadata as historical truth: explicitly rejected.
- Public retry route: absent from the corrected active governing contract.
- Secondary task creation route: absent.
- `shipping_label` task creation: prohibited.
- Alternate completion writer: no fifth writer authorized; current A/B/C plus future D remain the model.

## 9. Four-Writer Preservation

Current repository target evidence remains:

```text
Current: A/B/C = 3 existing production DELIVERED writers
Future:  D = Job 2.11 delivery-originated writer
Target:   A/B/C/D = 4
```

No fifth production writer was identified in the correction evidence. A fresh source scan remains mandatory before implementation authorization.

## 10. Explicit Non-Implementation Record

No application source file was edited. No schema or migration was added. No database was mutated. No runtime gate was opened. No Job 2.11 implementation test was executed. Documentation changes do not constitute implementation evidence.

## 11. Independent Re-Examination #2 Package

Required package:

- Business Identity Architecture Decision — persisted.
- Canonical I-01–I-32 ledger — persisted.
- Corrected Implementation Plan — updated.
- Corrected Final Reconciled Specification — updated.
- Post-Re-Examination Correction Report — this document.
- Contradictory historical artifacts — explicitly superseded.

Next workflow step is Independent Re-Examination #2. No implementation authorization may be inferred until that examination separately resolves the package.

## 12. Final Status

```text
JOB 2.11 POST-RE-EXAMINATION CORRECTION
→ CORRECTED — READY FOR INDEPENDENT RE-EXAMINATION #2
```