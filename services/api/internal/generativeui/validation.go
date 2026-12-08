package generativeui

import (
	"encoding/json"
	"fmt"
	"math"
	"net/url"
	"strings"
)

func ValidateBlock(block Block) error {
	if strings.TrimSpace(block.ID) == "" {
		return fmt.Errorf("UI block id is required")
	}

	if block.InitialState == nil {
		return fmt.Errorf("initialState is required")
	}

	if len(block.InitialState) > 200 {
		return fmt.Errorf("too many state keys")
	}

	for key, value := range block.InitialState {
		if strings.TrimSpace(key) == "" {
			return fmt.Errorf("state key must not be empty")
		}

		// 类型 switch 检查 any 中实际保存的类型。
		// 交互状态允许布尔值、字符串和有限数字。
		switch value := value.(type) {
		case bool:
			// 布尔状态供复选框和 countChecked 使用。
		case string:
			// Input、Select 和 Radio 使用字符串状态。
			// 空字符串也是合法初始值，代表尚未填写或选择。
		case float64:
			// JSON 数字解码到 any 后是 float64。
			if math.IsNaN(value) || math.IsInf(value, 0) {
				return fmt.Errorf("state number must be finite: %q", key)
			}
		default:
			return fmt.Errorf("state must be boolean, string or number: %q", key)
		}
	}

	return nil
}

func ValidateNode(node Node, state map[string]any) error {
	if strings.TrimSpace(node.ID) == "" || strings.TrimSpace(node.Label) == "" {
		return fmt.Errorf("node id and label are required")
	}
	mismatch := fmt.Errorf("node properties must match type: %q", node.Type)
	switch properties := node.Properties.(type) {
	case *CardProperties:
		if properties == nil || node.Type != "card" {
			return mismatch
		}
		return nil
	case *CheckboxProperties:
		if properties == nil || node.Type != "checkbox" {
			return mismatch
		}
		return validateCheckbox(properties, state, node.Label)
	case *RadioProperties:
		if properties == nil || node.Type != "radio" {
			return mismatch
		}
		if strings.TrimSpace(properties.Bind) == "" {
			return fmt.Errorf("radio bind is required")
		}
		if _, ok := state[properties.Bind].(string); !ok {
			return fmt.Errorf("radio must bind to string state: %q", properties.Bind)
		}
		if strings.TrimSpace(properties.Value) == "" {
			return fmt.Errorf("radio value must not be empty")
		}
		return nil
	case *ProgressProperties:
		if properties == nil || node.Type != "progress" {
			return mismatch
		}
		return validateProgress(properties, state, node.Label)
	case *SliderProperties:
		if properties == nil || node.Type != "slider" {
			return mismatch
		}
		return validateSlider(properties, state, node.Label)
	case *NumberProperties:
		if properties == nil || node.Type != "number" {
			return mismatch
		}
		return validateNumber(properties, state, node.Label)
	case *InputProperties:
		if properties == nil || node.Type != "input" {
			return mismatch
		}
		return validateInput(properties, state, node.Label)
	case *SelectProperties:
		if properties == nil || node.Type != "select" {
			return mismatch
		}
		return validateSelect(properties, state, node.Label)
	case *ButtonProperties:
		if properties == nil || node.Type != "button" {
			return mismatch
		}
		return validateButton(properties, state, node.Label)
	case *ImageProperties:
		if properties == nil || node.Type != "image" {
			return mismatch
		}
		return validateImage(properties, state, node.Label)
	case *MapProperties:
		if properties == nil || node.Type != "map" {
			return mismatch
		}
		return validateMap(properties, state)
	case *ImageGalleryProperties:
		if properties == nil || node.Type != "imageGallery" {
			return mismatch
		}
		return validateImageGallery(properties, state, node.Label)
	default:
		return mismatch
	}
}

func ValidateFlatNode(
	node FlatNode,
	state map[string]any,
	nodes map[string]FlatNode,
) error {
	// nodes 是当前块已通过校验的节点，key 是节点自己的 ID。
	if len(nodes) >= 200 {
		return fmt.Errorf("UI node limit exceeded")
	}

	// 新节点不能覆盖已经接收的节点。
	if _, exists := nodes[node.ID]; exists {
		return fmt.Errorf("duplicate node id: %q", node.ID)
	}

	if node.ParentID == nil {
		// 根节点必须是第一个节点，一个块不能出现第二个根节点。
		if len(nodes) != 0 {
			return fmt.Errorf("UI block must have exactly one root")
		}
	} else {
		// 根据当前节点的 parentId，查找已经保存的父节点。
		parent, exists := nodes[*node.ParentID]
		if !exists {
			return fmt.Errorf("parent node must appear first: %q", *node.ParentID)
		}

		// 只有 Card 可以承载子节点。
		if parent.Type != "card" {
			return fmt.Errorf("parent node must be a card: %q", *node.ParentID)
		}

		// 当前节点先计为一层，每向上找到一个祖先再加一层。
		// 只沿父节点链检查，不遍历其他兄弟节点或整张卡片。
		depth := 1
		for {
			depth++
			if depth > 16 {
				return fmt.Errorf("UI tree exceeds depth limit")
			}

			if parent.ParentID == nil {
				break
			}

			// 集合里只有已通过校验的节点，因此祖先关系已经检查过。
			parent = nodes[*parent.ParentID]
		}
	}

	// 最后由节点类型检查公共字段和组件属性。
	// node.Node 取出 FlatNode 中嵌入的 Node。
	if err := ValidateNode(node.Node, state); err != nil {
		return err
	}
	if radio, ok := node.Properties.(*RadioProperties); ok {
		for _, existing := range nodes {
			if other, ok := existing.Properties.(*RadioProperties); ok &&
				other.Bind == radio.Bind && other.Value == radio.Value {
				return fmt.Errorf("duplicate radio value %q for state: %q", radio.Value, radio.Bind)
			}
		}
	}
	return nil
}

// 同组的后续选项可能匹配默认值，因此只能在整块接收完后检查。
func validateRadioGroups(state map[string]any, nodes map[string]FlatNode) error {
	matched := make(map[string]bool)
	for _, node := range nodes {
		radio, ok := node.Properties.(*RadioProperties)
		if !ok {
			continue
		}
		selected := state[radio.Bind].(string)
		matched[radio.Bind] = matched[radio.Bind] || selected == "" || selected == radio.Value
	}
	for bind, valid := range matched {
		if !valid {
			return fmt.Errorf("radio initial value must match an option: %q", bind)
		}
	}
	return nil
}

// 旧消息保留 city + destination；新消息将完整地点集合声明在 places 中。
func validateMap(properties *MapProperties, state map[string]any) error {
	if properties.Places == nil {
		if strings.TrimSpace(properties.City) == "" || strings.TrimSpace(properties.Destination) == "" {
			return fmt.Errorf("map city and destination are required")
		}
		if properties.Route != nil {
			return fmt.Errorf("map route requires places")
		}
		if properties.Bind != "" {
			return fmt.Errorf("map bind requires places")
		}
		return nil
	}
	if properties.City != "" || properties.Destination != "" {
		return fmt.Errorf("map must not mix places with legacy city and destination")
	}
	if len(properties.Places) == 0 || len(properties.Places) > 200 {
		return fmt.Errorf("map must contain 1 to 200 places")
	}
	ids := make(map[string]struct{})
	for _, place := range properties.Places {
		if strings.TrimSpace(place.ID) == "" || strings.TrimSpace(place.City) == "" ||
			strings.TrimSpace(place.Destination) == "" {
			return fmt.Errorf("map place id, city and destination are required")
		}
		if _, exists := ids[place.ID]; exists {
			return fmt.Errorf("duplicate map place id: %q", place.ID)
		}
		ids[place.ID] = struct{}{}
	}
	if route := properties.Route; route != nil {
		if route.Mode != "driving" {
			return fmt.Errorf("map route mode must be driving")
		}
		if strings.TrimSpace(route.Start.City) == "" || strings.TrimSpace(route.Start.Destination) == "" {
			return fmt.Errorf("map route start city and destination are required")
		}
		selected, ok := state[properties.Bind].(string)
		if properties.Bind == "" || !ok || selected == "" {
			return fmt.Errorf("map route requires a bound initial destination")
		}
	}
	if properties.Bind != "" {
		selected, ok := state[properties.Bind].(string)
		if !ok {
			return fmt.Errorf("map must bind to string state: %q", properties.Bind)
		}
		if selected != "" {
			if _, exists := ids[selected]; !exists {
				return fmt.Errorf("map initial value must match a place id: %q", properties.Bind)
			}
		}
	}
	return nil
}

func validateCheckbox(properties *CheckboxProperties, state map[string]any, label string) error {
	// bind 引用的状态必须是布尔值。
	if _, ok := state[properties.Bind].(bool); !ok {
		return fmt.Errorf("checkbox must bind to boolean state: %q", properties.Bind)
	}
	return nil
}

func validateProgress(properties *ProgressProperties, state map[string]any, label string) error {
	if properties.Max == nil || *properties.Max <= 0 {
		return fmt.Errorf("progress max must be positive")
	}

	// Progress 的 valueFrom 使用 countChecked 格式。
	var expression Value
	if err := json.Unmarshal(properties.ValueFrom, &expression); err != nil {
		return fmt.Errorf("decode progress expression: %w", err)
	}

	if expression.Fn != "countChecked" {
		return fmt.Errorf("unsupported progress expression")
	}

	if expression.Args == nil {
		return fmt.Errorf("countChecked args are required")
	}

	for _, key := range expression.Args {
		if _, ok := state[key].(bool); !ok {
			return fmt.Errorf("progress must reference boolean state: %q", key)
		}
	}
	return nil
}

func validateSlider(properties *SliderProperties, state map[string]any, label string) error {
	if properties.Min == nil || properties.Max == nil || properties.Step == nil {
		return fmt.Errorf("slider min, max and step are required")
	}

	min := *properties.Min
	max := *properties.Max
	step := *properties.Step

	if min >= max {
		return fmt.Errorf("slider min must be less than max")
	}

	if step <= 0 {
		return fmt.Errorf("slider step must be positive")
	}

	value, ok := state[properties.Bind].(float64)
	if !ok {
		return fmt.Errorf("slider must bind to numeric state: %q", properties.Bind)
	}

	if value < min || value > max {
		return fmt.Errorf("slider initial value is outside range: %q", properties.Bind)
	}
	return nil
}

func validateNumber(properties *NumberProperties, state map[string]any, label string) error {
	// Number 的 valueFrom 是数学 AST，继续调用已有的表达式校验。
	var expression *MathExpression
	if err := json.Unmarshal(properties.ValueFrom, &expression); err != nil {
		return fmt.Errorf("decode number expression: %w", err)
	}

	count := 0
	if err := validateMathExpression(expression, state, 1, &count); err != nil {
		return err
	}
	return nil
}

func validateInput(properties *InputProperties, state map[string]any, label string) error {
	// 初始值允许为空；这里检查声明，不检查用户是否已经填写完成。
	if _, ok := state[properties.Bind].(string); !ok {
		return fmt.Errorf("input must bind to string state: %q", properties.Bind)
	}

	if properties.MinLength != nil && *properties.MinLength < 0 {
		return fmt.Errorf("input minLength must not be negative")
	}

	if properties.MaxLength != nil && *properties.MaxLength < 0 {
		return fmt.Errorf("input maxLength must not be negative")
	}

	if properties.MinLength != nil && properties.MaxLength != nil &&
		*properties.MinLength > *properties.MaxLength {
		return fmt.Errorf("input minLength must not exceed maxLength")
	}
	return nil
}

func validateSelect(properties *SelectProperties, state map[string]any, label string) error {
	value, ok := state[properties.Bind].(string)
	if !ok {
		return fmt.Errorf("select must bind to string state: %q", properties.Bind)
	}

	if len(properties.Options) == 0 {
		return fmt.Errorf("select options must not be empty")
	}

	values := make(map[string]struct{})
	for _, option := range properties.Options {
		// 空字符串保留给“未选择”，不能作为真实选项值。
		if strings.TrimSpace(option.Label) == "" ||
			strings.TrimSpace(option.Value) == "" {
			return fmt.Errorf("select option label and value must not be empty")
		}

		if _, exists := values[option.Value]; exists {
			return fmt.Errorf("duplicate select option value: %q", option.Value)
		}

		values[option.Value] = struct{}{}
	}

	if value != "" {
		if _, exists := values[value]; !exists {
			return fmt.Errorf("select initial value must match an option: %q", properties.Bind)
		}
	}
	return nil
}

func validateButton(properties *ButtonProperties, state map[string]any, label string) error {
	if len(properties.Keys) == 0 {
		return fmt.Errorf("button keys must not be empty")
	}

	keys := make(map[string]struct{})
	for _, key := range properties.Keys {
		if _, exists := state[key]; !exists {
			return fmt.Errorf("button key must reference state: %q", key)
		}

		if _, exists := keys[key]; exists {
			return fmt.Errorf("duplicate button key: %q", key)
		}

		keys[key] = struct{}{}
	}

	if strings.TrimSpace(properties.PromptTemplate) == "" {
		return fmt.Errorf("button promptTemplate must not be empty")
	}

	// 只检查模板中的占位符，不在后端替换用户当前值。
	parts := strings.Split(properties.PromptTemplate, "{{")
	for _, part := range parts[1:] {
		key, _, found := strings.Cut(part, "}}")
		if !found {
			return fmt.Errorf("button placeholder is missing closing marker")
		}

		if _, exists := keys[key]; !exists {
			return fmt.Errorf("button placeholder must reference declared key: %q", key)
		}
	}
	return nil
}

func validateImage(properties *ImageProperties, state map[string]any, label string) error {
	if err := validateImageItem(ImageItem{
		URL:   properties.URL,
		Label: label,
		Alt:   properties.Alt,
	}); err != nil {
		return err
	}
	return nil
}

func validateImageGallery(properties *ImageGalleryProperties, state map[string]any, label string) error {
	if len(properties.Images) == 0 || len(properties.Images) > 200 {
		return fmt.Errorf("imageGallery must contain 1 to 200 images")
	}

	for _, image := range properties.Images {
		if err := validateImageItem(image); err != nil {
			return err
		}
	}
	return nil
}

func validateImageItem(image ImageItem) error {
	if strings.TrimSpace(image.Label) == "" || strings.TrimSpace(image.Alt) == "" {
		return fmt.Errorf("image label and alt are required")
	}
	// 允许站内根路径和 HTTP(S) 图片。Go 不下载图片，只校验交给浏览器的地址。
	if image.URL == "" || strings.TrimSpace(image.URL) != image.URL || strings.Contains(image.URL, "\\") {
		return fmt.Errorf("invalid image URL")
	}
	parsed, err := url.Parse(image.URL)
	if err != nil {
		return fmt.Errorf("invalid image URL: %w", err)
	}
	if strings.HasPrefix(image.URL, "/") && !strings.HasPrefix(image.URL, "//") {
		return nil
	}
	if (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Hostname() == "" || parsed.User != nil {
		return fmt.Errorf("image URL must use HTTP(S) or a root-relative path")
	}
	return nil
}

func validateMathExpression(
	expression *MathExpression,
	state map[string]any,
	depth int,
	count *int,
) error {
	if expression == nil {
		return fmt.Errorf("math expression is required")
	}

	if depth > 16 || *count >= 200 {
		return fmt.Errorf("math expression exceeds depth or node limit")
	}

	*count = *count + 1

	switch expression.Type {
	case "constant":
		if expression.Value == nil {
			return fmt.Errorf("constant value is required")
		}

		value := *expression.Value
		if math.IsNaN(value) || math.IsInf(value, 0) {
			return fmt.Errorf("constant value must be finite")
		}
	case "variable":
		if _, ok := state[expression.Key].(float64); !ok {
			return fmt.Errorf(
				"math variable must reference numeric state: %q",
				expression.Key,
			)
		}
	case "operator":
		// 白名单仅允许四则运算。
		switch expression.Operator {
		case "+", "-", "*", "/":
		default:
			return fmt.Errorf(
				"unsupported math operator: %q",
				expression.Operator,
			)
		}
		if err := validateMathExpression(
			expression.Left, state, depth+1, count,
		); err != nil {
			return err
		}

		if err := validateMathExpression(
			expression.Right, state, depth+1, count,
		); err != nil {
			return err
		}
	default:
		return fmt.Errorf(
			"unsupported math expression type: %q",
			expression.Type,
		)
	}

	return nil
}

// 当前值独立于 initialState 校验；必填、文本长度等提交规则不阻止用户保存编辑中的值。
func ValidateStateUpdate(block *UIBlock, key string, value any) error {
	initial, exists := block.InitialState[key]
	if !exists {
		return fmt.Errorf("状态键不存在: %q", key)
	}
	validType := false
	switch initial.(type) {
	case string:
		_, validType = value.(string)
	case bool:
		_, validType = value.(bool)
	case float64:
		number, ok := value.(float64)
		validType = ok && !math.IsNaN(number) && !math.IsInf(number, 0)
	}
	if !validType {
		return fmt.Errorf("状态值类型与声明不匹配: %q", key)
	}

	hasRadio, matchesRadio := false, false
	var visit func(*UINode) error
	visit = func(node *UINode) error {
		if node == nil {
			return nil
		}
		switch properties := node.Properties.(type) {
		case *RadioProperties:
			if properties.Bind == key {
				hasRadio = true
				matchesRadio = matchesRadio || value == "" || value == properties.Value
			}
		case *SelectProperties:
			if properties.Bind == key && value != "" {
				matched := false
				for _, option := range properties.Options {
					matched = matched || value == option.Value
				}
				if !matched {
					return fmt.Errorf("所选值不在选项中: %q", key)
				}
			}
		case *MapProperties:
			if properties.Bind == key && value != "" {
				matched := false
				for _, place := range properties.Places {
					matched = matched || value == place.ID
				}
				if !matched {
					return fmt.Errorf("所选值不在地图地点中: %q", key)
				}
			}
		case *SliderProperties:
			if properties.Bind == key {
				number := value.(float64)
				if (properties.Min != nil && number < *properties.Min) || (properties.Max != nil && number > *properties.Max) {
					return fmt.Errorf("滑块值超出范围: %q", key)
				}
			}
		}
		for i := range node.Children {
			if err := visit(&node.Children[i]); err != nil {
				return err
			}
		}
		return nil
	}
	if err := visit(block.Tree); err != nil {
		return err
	}
	if hasRadio && !matchesRadio {
		return fmt.Errorf("所选值不在单选选项中: %q", key)
	}
	return nil
}
