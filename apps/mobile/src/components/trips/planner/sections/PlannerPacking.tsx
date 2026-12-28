import React, { useState } from 'react';
import {
  packingCounts,
  packingRowId,
} from '../../../../utils/plannerPackingScope';
import { View, Text, Pressable } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  LinearTransition,
} from 'react-native-reanimated';
import { format } from 'date-fns';
import { haptics } from '../../../../utils/haptics';
import AppIcon from '../../../common/AppIcon';
import { Badge } from '../../../ui';
import { EmptyState } from '../../../ui/EmptyState';
import { getCategoryConfig, SectionHeader } from './PlannerControls';
import { taskStyles } from './plannerStyles';
import { type PlannerWorkspace } from './usePlannerWorkspace';

export const PlannerPacking = ({
  checkItems,
  checklistAvailable,
  packingAvailable,
  taskFilter,
  theme,
  checkDone,
  checkProgress,
  packDone,
  packTotal,
  packProgress,
  openWizard,
  setTaskFilter,
  toggleChecklistItem,
  deleteChecklistItem,
  packingCategories,
  packingWritable,
  assignablePackingItem,
  packingAssigneeLabel,
  openPackingAssignment,
  initializePackingList,
  togglePackingItem,
  deletePackingItem,
}: Pick<
  PlannerWorkspace,
  | 'checkItems'
  | 'checklistAvailable'
  | 'packingAvailable'
  | 'taskFilter'
  | 'theme'
  | 'checkDone'
  | 'checkProgress'
  | 'packDone'
  | 'packTotal'
  | 'packProgress'
  | 'openWizard'
  | 'setTaskFilter'
  | 'toggleChecklistItem'
  | 'deleteChecklistItem'
  | 'packingCategories'
  | 'packingWritable'
  | 'assignablePackingItem'
  | 'packingAssigneeLabel'
  | 'openPackingAssignment'
  | 'initializePackingList'
  | 'togglePackingItem'
  | 'deletePackingItem'
>) => {
  const [packScope, setPackScope] = useState<'personal' | 'shared'>('personal');
  const scopeCategories = packingCategories
    .map(category => ({
      ...category,
      items: category.items.filter(item =>
        packScope === 'shared'
          ? item.scope === 'shared'
          : item.scope !== 'shared',
      ),
    }))
    .filter(category => category.items.length > 0);
  const scopeCounts = packingCounts(scopeCategories);
  const filteredCheckItems = checkItems.filter((entry: any) => {
    if (taskFilter === 'todo') return !entry.checked;
    if (taskFilter === 'done') return !!entry.checked;
    return true;
  });

  return (
    <Animated.View entering={FadeIn} style={{ gap: 18 }}>
      {/* Readiness 2-Column Summary */}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View
          style={{
            flex: 1,
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.border,
            borderWidth: 1,
            borderRadius: 14,
            padding: 12,
            gap: 6,
          }}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: '700',
              color: theme.colors.textSecondary,
            }}
          >
            TASKS
          </Text>
          <Text
            style={{
              fontSize: 18,
              fontWeight: '800',
              color: theme.colors.textPrimary,
            }}
          >
            {checklistAvailable
              ? `${checkDone}/${checkItems.length}`
              : 'Unavailable'}
          </Text>
          <View
            style={{
              height: 4,
              borderRadius: 2,
              backgroundColor: theme.colors.surface,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                height: '100%',
                width: `${checklistAvailable ? checkProgress : 0}%` as any,
                backgroundColor: theme.colors.accent,
              }}
            />
          </View>
        </View>

        <View
          style={{
            flex: 1,
            backgroundColor: theme.colors.card,
            borderColor: theme.colors.border,
            borderWidth: 1,
            borderRadius: 14,
            padding: 12,
            gap: 6,
          }}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: '700',
              color: theme.colors.textSecondary,
            }}
          >
            PACKING
          </Text>
          <Text
            style={{
              fontSize: 18,
              fontWeight: '800',
              color: theme.colors.textPrimary,
            }}
          >
            {packingAvailable ? `${packDone}/${packTotal}` : 'Unavailable'}
          </Text>
          <View
            style={{
              height: 4,
              borderRadius: 2,
              backgroundColor: theme.colors.surface,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                height: '100%',
                width: `${packingAvailable ? packProgress : 0}%` as any,
                backgroundColor: theme.colors.positive,
              }}
            />
          </View>
        </View>
      </View>

      {/* To-Do Checklist */}
      {checklistAvailable ? (
        <View style={{ gap: 10 }}>
          <SectionHeader
            title="Trip Checklist"
            icon="check-square"
            iconColor={theme.colors.accent}
            count={checkItems.length}
            action={{
              label: 'Add Task',
              onPress: () => openWizard('checklist'),
            }}
          />

          {checkItems.length > 0 && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  { key: 'all', label: `All (${checkItems.length})` },
                  {
                    key: 'todo',
                    label: `To Do (${checkItems.length - checkDone})`,
                  },
                  { key: 'done', label: `Done (${checkDone})` },
                ] as const
              ).map(f => {
                const active = taskFilter === f.key;
                return (
                  <Pressable
                    key={f.key}
                    onPress={() => {
                      haptics.selection();
                      setTaskFilter(f.key);
                    }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 999,
                      borderWidth: 1,
                      backgroundColor: active
                        ? theme.colors.accent
                        : theme.colors.card,
                      borderColor: active
                        ? theme.colors.accent
                        : theme.colors.border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: active
                          ? theme.colors.accentOn
                          : theme.colors.textSecondary,
                      }}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          {checkItems.length === 0 ? (
            <EmptyState
              icon="check-circle"
              title="Checklist Clear"
              description="Create tasks to stay prepared before your departure."
              actionLabel="Add First Task"
              onAction={() => openWizard('checklist')}
            />
          ) : (
            <View
              style={[
                taskStyles(theme).wrapper,
                {
                  backgroundColor: theme.colors.card,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              {/* Header with Progress Bar */}
              <View
                style={[
                  taskStyles(theme).progressStrip,
                  {
                    borderBottomColor: theme.colors.border,
                  },
                ]}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={[
                      taskStyles(theme).progressLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    {checkDone} of {checkItems.length} completed
                  </Text>
                  <View style={taskStyles(theme).progressPill}>
                    <Text style={taskStyles(theme).progressPillText}>
                      {checkProgress}%
                    </Text>
                  </View>
                </View>
                <View
                  style={[
                    taskStyles(theme).progressTrack,
                    {
                      backgroundColor: theme.colors.surface,
                    },
                  ]}
                >
                  <View
                    style={[
                      taskStyles(theme).progressFill,
                      {
                        backgroundColor: theme.colors.warning,
                        width: `${Math.max(checkProgress, 4)}%` as any,
                      },
                    ]}
                  />
                </View>
              </View>

              {/* Task Rows */}
              <View style={taskStyles(theme).list}>
                {filteredCheckItems.map((entry: any, index: number) => (
                  <Animated.View
                    entering={FadeInDown.delay(index * 20)}
                    key={entry._id || index}
                    layout={LinearTransition.springify()}
                  >
                    <View
                      style={[
                        taskStyles(theme).row,
                        {
                          borderBottomColor: theme.isDark
                            ? 'rgba(255, 255, 255, 0.04)'
                            : 'rgba(0, 0, 0, 0.04)',
                          borderBottomWidth:
                            index === checkItems.length - 1 ? 0 : 1,
                        },
                      ]}
                    >
                      {/* Checkbox — Direct, highly responsive press target */}
                      <Pressable
                        hitSlop={10}
                        onPress={() => {
                          haptics.selection();
                          toggleChecklistItem(entry._id || entry.item);
                        }}
                        style={[
                          taskStyles(theme).checkbox,
                          entry.checked
                            ? {
                                backgroundColor: '#10B981',
                                borderColor: '#10B981',
                              }
                            : {
                                backgroundColor: theme.isDark
                                  ? 'rgba(255, 255, 255, 0.06)'
                                  : 'rgba(0, 0, 0, 0.04)',
                                borderColor: theme.isDark
                                  ? 'rgba(255, 255, 255, 0.22)'
                                  : 'rgba(0, 0, 0, 0.18)',
                              },
                        ]}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: !!entry.checked }}
                        accessibilityLabel={`Mark ${entry.item} as ${entry.checked ? 'incomplete' : 'complete'}`}
                      >
                        {entry.checked && (
                          <AppIcon name="check" size={12} color="#FFFFFF" />
                        )}
                      </Pressable>

                      {/* Title & Date — Clickable to toggle task */}
                      <Pressable
                        style={{ flex: 1, gap: 3, paddingVertical: 3 }}
                        onPress={() => {
                          haptics.selection();
                          toggleChecklistItem(entry._id || entry.item);
                        }}
                      >
                        <Text
                          style={[
                            taskStyles(theme).taskText,
                            { color: theme.colors.textPrimary },
                            entry.checked && {
                              color: theme.colors.textTertiary,
                              textDecorationLine: 'line-through',
                            },
                          ]}
                          numberOfLines={2}
                        >
                          {entry.item}
                        </Text>

                        {entry.dueDate ? (
                          <View style={taskStyles(theme).dueRow}>
                            <AppIcon
                              name="calendar"
                              size={10}
                              color={theme.colors.textTertiary}
                            />
                            <Text
                              style={[
                                taskStyles(theme).dueText,
                                { color: theme.colors.textTertiary },
                              ]}
                            >
                              Due {format(new Date(entry.dueDate), 'MMM d')}
                            </Text>
                          </View>
                        ) : null}
                      </Pressable>

                      {/* Priority Badge */}
                      {entry.priority === 'high' && (
                        <View
                          style={[
                            taskStyles(theme).priorityPill,
                            {
                              backgroundColor: 'rgba(239, 68, 68, 0.12)',
                              borderColor: 'rgba(239, 68, 68, 0.25)',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              taskStyles(theme).priorityText,
                              { color: '#EF4444' },
                            ]}
                          >
                            HIGH
                          </Text>
                        </View>
                      )}
                      {entry.priority === 'medium' && (
                        <View
                          style={[
                            taskStyles(theme).priorityPill,
                            {
                              backgroundColor: 'rgba(245, 158, 11, 0.12)',
                              borderColor: 'rgba(245, 158, 11, 0.25)',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              taskStyles(theme).priorityText,
                              { color: '#F59E0B' },
                            ]}
                          >
                            MED
                          </Text>
                        </View>
                      )}

                      {/* Actions */}
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <Pressable
                          onPress={() => openWizard('checklist', entry)}
                          style={taskStyles(theme).actionBtn}
                          hitSlop={8}
                          accessibilityLabel="Edit task"
                        >
                          <AppIcon
                            name="edit-2"
                            size={13}
                            color={theme.colors.textSecondary}
                          />
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            deleteChecklistItem(entry._id || entry.item)
                          }
                          style={taskStyles(theme).actionBtn}
                          hitSlop={8}
                          accessibilityLabel="Delete task"
                        >
                          <AppIcon
                            name="trash-2"
                            size={13}
                            color={theme.colors.textTertiary}
                          />
                        </Pressable>
                      </View>
                    </View>
                  </Animated.View>
                ))}
              </View>
            </View>
          )}
        </View>
      ) : (
        <Text style={{ color: theme.colors.textSecondary }}>
          Checklist unavailable
        </Text>
      )}

      {/* Luggage Packing List */}
      {packingAvailable ? (
        <View style={{ gap: 10 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <SectionHeader
              title="Luggage & Packing"
              icon="package"
              iconColor={theme.colors.danger}
              count={scopeCounts.total}
            />
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {packingWritable &&
                packScope === 'personal' &&
                scopeCategories.length === 0 && (
                  <Pressable
                    onPress={() => {
                      haptics.light();
                      initializePackingList();
                    }}
                    style={[
                      taskStyles(theme).topActionBtn,
                      {
                        borderColor: theme.colors.border,
                        backgroundColor: theme.colors.surfaceElevated,
                      },
                    ]}
                  >
                    <AppIcon name="zap" size={11} color={theme.colors.accent} />
                    <Text
                      style={[
                        taskStyles(theme).topActionText,
                        { color: theme.colors.accent },
                      ]}
                    >
                      Load Defaults
                    </Text>
                  </Pressable>
                )}
              <Pressable
                disabled={!packingWritable}
                onPress={() => openWizard('packing', undefined, packScope)}
                style={[
                  taskStyles(theme).topActionBtn,
                  {
                    borderColor: `${theme.colors.danger}30`,
                    backgroundColor: `${theme.colors.danger}12`,
                  },
                ]}
              >
                <AppIcon name="plus" size={11} color={theme.colors.danger} />
                <Text
                  style={[
                    taskStyles(theme).topActionText,
                    { color: theme.colors.danger },
                  ]}
                >
                  Add Item
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['personal', 'shared'] as const).map(scope => (
              <Pressable
                key={scope}
                accessibilityRole="button"
                accessibilityState={{ selected: scope === packScope }}
                onPress={() => setPackScope(scope)}
                style={[
                  taskStyles(theme).topActionBtn,
                  {
                    flex: 1,
                    justifyContent: 'center',
                    borderColor:
                      scope === packScope
                        ? theme.colors.accent
                        : theme.colors.border,
                    backgroundColor:
                      scope === packScope
                        ? theme.colors.surfaceElevated
                        : theme.colors.surface,
                  },
                ]}
              >
                <Text
                  style={[
                    taskStyles(theme).topActionText,
                    {
                      color:
                        scope === packScope
                          ? theme.colors.accent
                          : theme.colors.textSecondary,
                    },
                  ]}
                >
                  {scope === 'personal' ? 'My packing' : 'Shared gear'}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>
            {scopeCounts.done}/{scopeCounts.total} packed ·{' '}
            {scopeCounts.essentialRemaining} essentials remaining
          </Text>
          {scopeCategories.length === 0 ? (
            <EmptyState
              icon="package"
              title={
                packScope === 'personal'
                  ? 'My packing is empty'
                  : 'No shared gear'
              }
              description={
                packScope === 'personal'
                  ? 'Add private items or load your personal starter list.'
                  : 'Add gear intended for the whole group.'
              }
              actionLabel={
                packingWritable
                  ? packScope === 'personal'
                    ? 'Load Default List'
                    : 'Add Shared Gear'
                  : undefined
              }
              onAction={
                packingWritable
                  ? () =>
                      packScope === 'personal'
                        ? initializePackingList()
                        : openWizard('packing', undefined, 'shared')
                  : undefined
              }
            />
          ) : (
            <View style={{ gap: 10 }}>
              {/* Overall Packing Progress */}
              <View
                style={[
                  taskStyles(theme).progressStrip,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.isDark
                      ? 'rgba(255, 255, 255, 0.08)'
                      : 'rgba(0, 0, 0, 0.06)',
                    borderRadius: 12,
                    borderWidth: 1,
                  },
                ]}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={[
                      taskStyles(theme).progressLabel,
                      { color: theme.colors.textSecondary },
                    ]}
                  >
                    {scopeCounts.done} of {scopeCounts.total} packed
                  </Text>
                  <View
                    style={[
                      taskStyles(theme).progressPill,
                      { backgroundColor: 'rgba(239, 68, 68, 0.12)' },
                    ]}
                  >
                    <Text
                      style={[
                        taskStyles(theme).progressPillText,
                        { color: '#EF4444' },
                      ]}
                    >
                      {scopeCounts.percent}%
                    </Text>
                  </View>
                </View>
                <View
                  style={[
                    taskStyles(theme).progressTrack,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(255, 255, 255, 0.08)'
                        : 'rgba(0, 0, 0, 0.06)',
                    },
                  ]}
                >
                  <View
                    style={[
                      taskStyles(theme).progressFill,
                      {
                        backgroundColor: theme.colors.accent,
                        width: `${scopeCounts.percent}%` as any,
                      },
                    ]}
                  />
                </View>
              </View>

              {/* Categorized Luggage Sections */}
              {scopeCategories.map((category, catIndex) => {
                const catConfig = getCategoryConfig(category.category);
                const catItems = category.items || [];
                const catDone = catItems.filter(i => i.checked === true).length;

                return (
                  <Animated.View
                    key={`cat-${category._id || catIndex}`}
                    entering={FadeInDown.delay(catIndex * 30)}
                  >
                    <View
                      style={[
                        taskStyles(theme).wrapper,
                        {
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.isDark
                            ? 'rgba(255, 255, 255, 0.08)'
                            : 'rgba(0, 0, 0, 0.06)',
                        },
                      ]}
                    >
                      {/* Category Header */}
                      <View
                        style={[
                          taskStyles(theme).catHeader,
                          {
                            borderBottomColor: theme.isDark
                              ? 'rgba(255, 255, 255, 0.06)'
                              : 'rgba(0, 0, 0, 0.05)',
                          },
                        ]}
                      >
                        <View
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <View
                            style={[
                              taskStyles(theme).catIconBox,
                              {
                                backgroundColor: `${catConfig.color}14`,
                                borderColor: `${catConfig.color}24`,
                              },
                            ]}
                          >
                            <AppIcon
                              name={catConfig.icon as any}
                              size={13}
                              color={catConfig.color}
                            />
                          </View>
                          <Text
                            style={[
                              taskStyles(theme).catTitle,
                              { color: theme.colors.textPrimary },
                            ]}
                          >
                            {category.category}
                          </Text>
                        </View>
                        <View
                          style={[
                            taskStyles(theme).catCountPill,
                            { backgroundColor: `${catConfig.color}12` },
                          ]}
                        >
                          <Text
                            style={[
                              taskStyles(theme).catCountText,
                              { color: catConfig.color },
                            ]}
                          >
                            {catDone}/{catItems.length}
                          </Text>
                        </View>
                      </View>

                      {/* Items List */}
                      <View style={taskStyles(theme).list}>
                        {catItems.map((entry: any, itemIndex: number) => (
                          <Animated.View
                            key={`pack-${category._id}-${entry._id || itemIndex}`}
                            entering={FadeInDown.delay(itemIndex * 15)}
                            layout={LinearTransition.springify()}
                          >
                            <View
                              style={[
                                taskStyles(theme).row,
                                {
                                  borderBottomColor: theme.isDark
                                    ? 'rgba(255, 255, 255, 0.04)'
                                    : 'rgba(0, 0, 0, 0.04)',
                                  borderBottomWidth:
                                    itemIndex === catItems.length - 1 ? 0 : 1,
                                },
                              ]}
                            >
                              {/* Checkbox — Direct, highly responsive press target */}
                              <Pressable
                                hitSlop={10}
                                disabled={
                                  !packingWritable ||
                                  !packingRowId(category) ||
                                  !packingRowId(entry)
                                }
                                onPress={() => {
                                  haptics.selection();
                                  togglePackingItem({
                                    categoryId: packingRowId(category),
                                    itemId: packingRowId(entry),
                                  });
                                }}
                                style={[
                                  taskStyles(theme).checkbox,
                                  entry.checked
                                    ? {
                                        backgroundColor: '#10B981',
                                        borderColor: '#10B981',
                                      }
                                    : {
                                        backgroundColor: theme.isDark
                                          ? 'rgba(255, 255, 255, 0.06)'
                                          : 'rgba(0, 0, 0, 0.04)',
                                        borderColor: theme.isDark
                                          ? 'rgba(255, 255, 255, 0.22)'
                                          : 'rgba(0, 0, 0, 0.18)',
                                      },
                                ]}
                                accessibilityRole="checkbox"
                                accessibilityState={{
                                  checked: !!entry.checked,
                                }}
                                accessibilityLabel={`Mark ${entry.name} as ${entry.checked ? 'unpacked' : 'packed'}`}
                              >
                                {entry.checked && (
                                  <AppIcon
                                    name="check"
                                    size={12}
                                    color="#FFFFFF"
                                  />
                                )}
                              </Pressable>

                              {/* Item Name — Clickable to toggle */}
                              <Pressable
                                style={{ flex: 1, paddingVertical: 3 }}
                                disabled={
                                  !packingWritable ||
                                  !packingRowId(category) ||
                                  !packingRowId(entry)
                                }
                                onPress={() => {
                                  haptics.selection();
                                  togglePackingItem({
                                    categoryId: packingRowId(category),
                                    itemId: packingRowId(entry),
                                  });
                                }}
                              >
                                <Text
                                  style={[
                                    taskStyles(theme).taskText,
                                    { color: theme.colors.textPrimary },
                                    entry.checked && {
                                      color: theme.colors.textTertiary,
                                      textDecorationLine: 'line-through',
                                    },
                                  ]}
                                  numberOfLines={1}
                                >
                                  {entry.name}
                                </Text>
                              </Pressable>

                              {entry.quantity > 1 && (
                                <View
                                  style={[
                                    taskStyles(theme).qtyPill,
                                    {
                                      backgroundColor: theme.isDark
                                        ? 'rgba(255, 255, 255, 0.08)'
                                        : 'rgba(0, 0, 0, 0.05)',
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      taskStyles(theme).qtyText,
                                      { color: theme.colors.textSecondary },
                                    ]}
                                  >
                                    × {entry.quantity}
                                  </Text>
                                </View>
                              )}

                              {entry.priority === 'essential' && (
                                <View
                                  style={[
                                    taskStyles(theme).priorityPill,
                                    {
                                      backgroundColor:
                                        'rgba(239, 68, 68, 0.12)',
                                      borderColor: 'rgba(239, 68, 68, 0.25)',
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      taskStyles(theme).priorityText,
                                      { color: '#EF4444' },
                                    ]}
                                  >
                                    MUST
                                  </Text>
                                </View>
                              )}

                              {entry.scope === 'shared' && (
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={`Assign ${entry.name}`}
                                  disabled={
                                    !assignablePackingItem(entry) ||
                                    !packingRowId(category) ||
                                    !packingRowId(entry)
                                  }
                                  onPress={() =>
                                    openPackingAssignment(category, entry)
                                  }
                                >
                                  <Text
                                    style={{
                                      color: theme.colors.accent,
                                      fontSize: 11,
                                      maxWidth: 80,
                                    }}
                                    numberOfLines={1}
                                  >
                                    {packingAssigneeLabel(entry.assignedTo)}
                                  </Text>
                                </Pressable>
                              )}
                              <Pressable
                                disabled={
                                  !packingWritable ||
                                  !packingRowId(category) ||
                                  !packingRowId(entry)
                                }
                                onPress={() =>
                                  deletePackingItem({
                                    categoryId: packingRowId(category),
                                    itemId: packingRowId(entry),
                                  })
                                }
                                style={taskStyles(theme).actionBtn}
                                hitSlop={8}
                                accessibilityLabel={`Delete ${entry.name}`}
                              >
                                <AppIcon
                                  name="trash-2"
                                  size={13}
                                  color={theme.colors.textTertiary}
                                />
                              </Pressable>
                            </View>
                          </Animated.View>
                        ))}
                      </View>
                    </View>
                  </Animated.View>
                );
              })}
            </View>
          )}
        </View>
      ) : (
        <Text style={{ color: theme.colors.textSecondary }}>
          Packing unavailable
        </Text>
      )}
    </Animated.View>
  );
};
