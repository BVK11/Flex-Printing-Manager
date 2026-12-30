'use strict';

const Counter = require('./Counter');
const Role = require('./Role');
const Permission = require('./Permission');
const RolePermission = require('./RolePermission');
const UserPermission = require('./UserPermission');
const User = require('./User');
const QualityCategory = require('./QualityCategory');
const FlexMaterialType = require('./FlexMaterialType');
const Supplier = require('./Supplier');
const Machine = require('./Machine');
const MachineMaterialType = require('./MachineMaterialType');
const MachineEmployee = require('./MachineEmployee');
const Customer = require('./Customer');
const FlexRoll = require('./FlexRoll');
const PricingRule = require('./PricingRule');
const PrintingRecord = require('./PrintingRecord');
const LeftoverPiece = require('./LeftoverPiece');
const MaterialTransaction = require('./MaterialTransaction');
const Payment = require('./Payment');
const Expense = require('./Expense');
const ShopSetting = require('./ShopSetting');
const ActivityLog = require('./ActivityLog');

// All 21 PRD collections + internal atomic sequence counter
module.exports = {
  Counter,
  Role,
  Permission,
  RolePermission,
  UserPermission,
  User,
  QualityCategory,
  FlexMaterialType,
  Supplier,
  Machine,
  MachineMaterialType,
  MachineEmployee,
  Customer,
  FlexRoll,
  PricingRule,
  PrintingRecord,
  LeftoverPiece,
  MaterialTransaction,
  Payment,
  Expense,
  ShopSetting,
  ActivityLog,
};
